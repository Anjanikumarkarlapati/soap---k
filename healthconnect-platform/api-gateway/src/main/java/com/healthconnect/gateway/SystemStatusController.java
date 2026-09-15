package com.healthconnect.gateway;

import org.springframework.cloud.client.discovery.ReactiveDiscoveryClient;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Admin-only service health summary. Uses friendly names so internal service IDs never reach the UI. */
@RestController
class SystemStatusController {

    private static final Map<String, String> SERVICES = new LinkedHashMap<>();

    static {
        SERVICES.put("AUTH-SERVICE", "Sign-in & accounts");
        SERVICES.put("PATIENT-SERVICE", "Patient records");
        SERVICES.put("PRACTITIONER-SERVICE", "Practitioner directory");
        SERVICES.put("APPOINTMENT-SERVICE", "Appointments & consultations");
        SERVICES.put("PRESCRIPTION-SERVICE", "Digital prescriptions");
    }

    private final ReactiveDiscoveryClient discovery;
    private final GatewayApplication.TokenVerifier tokens;

    SystemStatusController(ReactiveDiscoveryClient discovery, GatewayApplication.TokenVerifier tokens) {
        this.discovery = discovery;
        this.tokens = tokens;
    }

    @GetMapping("/api/system/status")
    Mono<ResponseEntity<Object>> status(@RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String auth) {
        var claims = tokens.verify(auth);
        if (claims.isEmpty()) {
            return Mono.just(error(HttpStatus.UNAUTHORIZED, "Missing, invalid or expired token"));
        }
        if (!"ADMIN".equals(claims.get().get("role", String.class))) {
            return Mono.just(error(HttpStatus.FORBIDDEN, "You do not have access to this record"));
        }
        return Flux.fromIterable(SERVICES.entrySet())
                .concatMap(e -> discovery.getInstances(e.getKey()).count()
                        .onErrorReturn(0L)
                        .map(n -> Map.<String, Object>of("name", e.getValue(), "instances", n, "status", n > 0 ? "UP" : "DOWN")))
                .collectList()
                .map(list -> ResponseEntity.ok((Object) Map.of("gateway", "UP", "services", list)));
    }

    private static ResponseEntity<Object> error(HttpStatus status, String message) {
        return ResponseEntity.status(status).body(Map.of("status", status.value(), "message", message, "services", List.of()));
    }
}
