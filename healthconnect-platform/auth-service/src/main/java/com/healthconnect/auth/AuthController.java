package com.healthconnect.auth;

import com.healthconnect.auth.AuthServiceApplication.UserRepository;
import com.healthconnect.common.ApiException;
import com.healthconnect.common.Audit;
import com.healthconnect.common.AuthUser;
import com.healthconnect.common.JwtService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@RestController
@RequestMapping("/api/auth")
class AuthController {

    record LoginRequest(@NotBlank @Email String email, @NotBlank @Size(max = 100) String password) {}

    record RegisterRequest(@NotBlank @Size(max = 100) String name, @NotBlank @Email String email,
                           @NotBlank @Size(min = 8, max = 100) String password) {}

    record CreateUserRequest(@NotBlank @Size(max = 100) String name, @NotBlank @Email String email,
                             @NotBlank @Size(min = 8, max = 100) String password,
                             @NotBlank @Pattern(regexp = "PATIENT|PRACTITIONER|ADMIN") String role) {}

    record UserView(String id, String name, String email, String role, boolean active, Instant createdAt) {
        static UserView of(AppUser u) {
            return new UserView(u.id, u.name, u.email, u.role, u.active, u.createdAt);
        }
    }

    record TokenResponse(String token, long expiresInSeconds, UserView user) {}

    private record Attempts(int failures, Instant lockedUntil) {}

    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final JwtService jwt;
    private final int maxFailures;
    private final Duration lockout;
    // ponytail: per-instance brute-force counter; move to a shared store if auth-service runs many replicas
    private final Map<String, Attempts> attempts = new ConcurrentHashMap<>();

    AuthController(UserRepository users, PasswordEncoder encoder, JwtService jwt,
                   @Value("${healthconnect.login.max-failures}") int maxFailures,
                   @Value("${healthconnect.login.lockout}") Duration lockout) {
        this.users = users;
        this.encoder = encoder;
        this.jwt = jwt;
        this.maxFailures = maxFailures;
        this.lockout = lockout;
    }

    @PostMapping("/login")
    TokenResponse login(@Valid @RequestBody LoginRequest req) {
        String key = req.email().toLowerCase();
        Attempts a = attempts.get(key);
        if (a != null && a.lockedUntil() != null && a.lockedUntil().isAfter(Instant.now())) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "Too many failed sign-in attempts. Please try again later.");
        }
        AppUser user = users.findByEmailIgnoreCase(req.email())
                .filter(u -> encoder.matches(req.password(), u.passwordHash))
                .orElse(null);
        if (user == null) {
            attempts.merge(key, new Attempts(1, null), (old, one) -> {
                int failures = old.lockedUntil() != null ? 1 : old.failures() + 1; // expired lock starts a fresh count
                return new Attempts(failures, failures >= maxFailures ? Instant.now().plus(lockout) : null);
            });
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Invalid email or password");
        }
        attempts.remove(key);
        if (!user.active) {
            throw new ApiException(HttpStatus.FORBIDDEN, "This account is deactivated. Contact support.");
        }
        return token(user);
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    TokenResponse register(@Valid @RequestBody RegisterRequest req) {
        if (users.findByEmailIgnoreCase(req.email()).isPresent()) {
            throw ApiException.conflict("An account with this email already exists");
        }
        return token(users.save(new AppUser(null, req.email(), req.name().trim(), encoder.encode(req.password()), AuthUser.PATIENT)));
    }

    @GetMapping("/me")
    UserView me(@AuthenticationPrincipal AuthUser me) {
        return users.findById(me.id()).map(UserView::of).orElseThrow(() -> ApiException.notFound("Account"));
    }

    @GetMapping("/users")
    @PreAuthorize("hasRole('ADMIN')")
    List<UserView> list() {
        return users.findAll().stream().map(UserView::of).toList();
    }

    @PostMapping("/users")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    UserView create(@AuthenticationPrincipal AuthUser me, @Valid @RequestBody CreateUserRequest req) {
        if (users.findByEmailIgnoreCase(req.email()).isPresent()) {
            throw ApiException.conflict("An account with this email already exists");
        }
        AppUser u = users.save(new AppUser(null, req.email(), req.name().trim(), encoder.encode(req.password()), req.role()));
        Audit.record(me, "CREATE", "user", u.id);
        return UserView.of(u);
    }

    @PutMapping("/users/{id}/active")
    @PreAuthorize("hasRole('ADMIN')")
    UserView setActive(@AuthenticationPrincipal AuthUser me, @PathVariable String id, @RequestParam boolean value) {
        if (id.equals(me.id())) throw ApiException.invalidState("You cannot deactivate your own account");
        AppUser u = users.findById(id).orElseThrow(() -> ApiException.notFound("Account"));
        u.active = value;
        Audit.record(me, value ? "ACTIVATE" : "DEACTIVATE", "user", id);
        return UserView.of(users.save(u));
    }

    private TokenResponse token(AppUser u) {
        String token = jwt.issue(new AuthUser(u.id, u.name, u.email, u.role));
        return new TokenResponse(token, jwt.ttl().toSeconds(), UserView.of(u));
    }
}
