package com.healthconnect.common;

import io.jsonwebtoken.JwtException;
import org.junit.jupiter.api.Test;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class JwtServiceTest {

    static final String SECRET = "test-secret-test-secret-test-secret-0123456789";
    final JwtService jwt = new JwtService(SECRET, "healthconnect-auth", Duration.ofMinutes(5));
    final AuthUser user = new AuthUser("pat-1", "Alex", "alex@example.com", AuthUser.PATIENT);

    @Test
    void roundTrip() {
        assertThat(jwt.verify(jwt.issue(user))).isEqualTo(user);
    }

    @Test
    void rejectsTamperedToken() {
        String token = jwt.issue(user);
        String tampered = token.substring(0, token.length() - 3) + (token.endsWith("aaa") ? "bbb" : "aaa");
        assertThatThrownBy(() -> jwt.verify(tampered)).isInstanceOf(JwtException.class);
    }

    @Test
    void rejectsExpiredToken() {
        String token = new JwtService(SECRET, "healthconnect-auth", Duration.ofSeconds(-1)).issue(user);
        assertThatThrownBy(() -> jwt.verify(token)).isInstanceOf(JwtException.class);
    }

    @Test
    void rejectsOtherIssuerOrKey() {
        String otherIssuer = new JwtService(SECRET, "evil", Duration.ofMinutes(5)).issue(user);
        String otherKey = new JwtService(SECRET.replace('t', 'x'), "healthconnect-auth", Duration.ofMinutes(5)).issue(user);
        assertThatThrownBy(() -> jwt.verify(otherIssuer)).isInstanceOf(JwtException.class);
        assertThatThrownBy(() -> jwt.verify(otherKey)).isInstanceOf(JwtException.class);
    }
}
