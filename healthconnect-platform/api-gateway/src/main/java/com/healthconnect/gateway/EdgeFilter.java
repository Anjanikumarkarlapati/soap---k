package com.healthconnect.gateway;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/** Correlation IDs, rate limiting and JWT pre-check for every routed request. */
@Component
class EdgeFilter implements GlobalFilter, Ordered {

    static final String CID = "X-Correlation-Id";

    private final GatewayApplication.TokenVerifier tokens;
    private final int authLimit;
    private final int apiLimit;
    // ponytail: in-memory fixed window per gateway instance; use RequestRateLimiter + Redis when replicas must share limits
    private final Map<String, long[]> windows = new ConcurrentHashMap<>();

    EdgeFilter(GatewayApplication.TokenVerifier tokens,
               @Value("${healthconnect.rate-limit.auth-per-minute:10}") int authLimit,
               @Value("${healthconnect.rate-limit.api-per-minute:300}") int apiLimit) {
        this.tokens = tokens;
        this.authLimit = authLimit;
        this.apiLimit = apiLimit;
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        var req = exchange.getRequest();
        String path = req.getPath().value();
        String incoming = req.getHeaders().getFirst(CID);
        String cid = incoming == null || incoming.isBlank() || incoming.length() > 64 ? UUID.randomUUID().toString() : incoming;
        exchange.getResponse().getHeaders().set(CID, cid);

        boolean publicAuth = path.equals("/api/auth/login") || path.equals("/api/auth/register");
        boolean apiDocs = path.startsWith("/docs/") && path.endsWith("/v3/api-docs");
        var claims = tokens.verify(req.getHeaders().getFirst(HttpHeaders.AUTHORIZATION));

        String client = claims.map(c -> "user:" + c.getSubject()).orElseGet(() -> "ip:" + clientIp(exchange));
        if (!allow((publicAuth ? "auth|" : "api|") + client, publicAuth ? authLimit : apiLimit)) {
            return reject(exchange, HttpStatus.TOO_MANY_REQUESTS, "Too many requests. Please wait a moment and try again.", cid);
        }
        if (!publicAuth && !apiDocs && req.getMethod() != HttpMethod.OPTIONS && claims.isEmpty()) {
            return reject(exchange, HttpStatus.UNAUTHORIZED, "Missing, invalid or expired token", cid);
        }
        return chain.filter(exchange.mutate().request(r -> r.headers(h -> h.set(CID, cid))).build());
    }

    /** X-Real-IP is set by the frontend reverse proxy; the gateway must not be reachable directly in production. */
    private static String clientIp(ServerWebExchange exchange) {
        String real = exchange.getRequest().getHeaders().getFirst("X-Real-IP");
        if (real != null) return real;
        var addr = exchange.getRequest().getRemoteAddress();
        return addr == null ? "unknown" : addr.getAddress().getHostAddress();
    }

    boolean allow(String key, int limit) {
        long minute = System.currentTimeMillis() / 60_000;
        if (windows.size() > 50_000) windows.values().removeIf(w -> w[0] != minute);
        long[] w = windows.compute(key, (k, v) -> v == null || v[0] != minute ? new long[]{minute, 1} : new long[]{minute, v[1] + 1});
        return w[1] <= limit;
    }

    static Mono<Void> reject(ServerWebExchange exchange, HttpStatus status, String message, String cid) {
        var res = exchange.getResponse();
        res.setStatusCode(status);
        res.getHeaders().setContentType(MediaType.APPLICATION_JSON);
        String json = "{\"status\":" + status.value() + ",\"error\":\"" + status.getReasonPhrase()
                + "\",\"message\":\"" + message + "\",\"correlationId\":\"" + cid + "\"}";
        return res.writeWith(Mono.just(res.bufferFactory().wrap(json.getBytes(StandardCharsets.UTF_8))));
    }

    @Override
    public int getOrder() {
        return Ordered.HIGHEST_PRECEDENCE;
    }
}
