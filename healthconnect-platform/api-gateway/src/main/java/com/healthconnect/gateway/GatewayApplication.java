package com.healthconnect.gateway;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Optional;

@SpringBootApplication
public class GatewayApplication {

    public static void main(String[] args) {
        SpringApplication.run(GatewayApplication.class, args);
    }

    /** Edge-level token check. Services re-validate, so this only rejects obviously bad traffic early. */
    public interface TokenVerifier {
        Optional<Claims> verify(String authorizationHeader);
    }

    @Bean
    TokenVerifier tokenVerifier(@Value("${healthconnect.jwt.secret}") String secret,
                                @Value("${healthconnect.jwt.issuer}") String issuer) {
        SecretKey key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        var parser = Jwts.parser().verifyWith(key).requireIssuer(issuer).build();
        return header -> {
            if (header == null || !header.startsWith("Bearer ")) return Optional.empty();
            try {
                return Optional.of(parser.parseSignedClaims(header.substring(7)).getPayload());
            } catch (JwtException | IllegalArgumentException e) {
                return Optional.empty();
            }
        };
    }
}
