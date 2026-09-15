package com.healthconnect.common;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;

public class JwtService {

    private final SecretKey key;
    private final String issuer;
    private final Duration ttl;

    public JwtService(String secret, String issuer, Duration ttl) {
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8)); // throws if < 256 bits
        this.issuer = issuer;
        this.ttl = ttl;
    }

    public String issue(AuthUser user) {
        Instant now = Instant.now();
        return Jwts.builder()
                .issuer(issuer)
                .subject(user.id())
                .claim("name", user.name())
                .claim("email", user.email())
                .claim("role", user.role())
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plus(ttl)))
                .signWith(key)
                .compact();
    }

    /** Verifies signature, expiry and issuer; throws {@link io.jsonwebtoken.JwtException} otherwise. */
    public AuthUser verify(String token) {
        Claims c = Jwts.parser().verifyWith(key).requireIssuer(issuer).build().parseSignedClaims(token).getPayload();
        return new AuthUser(c.getSubject(), c.get("name", String.class), c.get("email", String.class), c.get("role", String.class));
    }

    public Duration ttl() {
        return ttl;
    }
}
