package com.healthconnect.auth;

import com.healthconnect.common.AuthUser;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

@SpringBootApplication
@EnableJpaRepositories(considerNestedRepositories = true)
public class AuthServiceApplication {

    public static void main(String[] args) {
        SpringApplication.run(AuthServiceApplication.class, args);
    }

    public interface UserRepository extends JpaRepository<AppUser, String> {
        Optional<AppUser> findByEmailIgnoreCase(String email);
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    /** Demo accounts. IDs are shared with the practitioner/patient demo profiles. Disable with DEMO_DATA=false. */
    @Bean
    @ConditionalOnProperty(name = "healthconnect.demo-data", havingValue = "true")
    ApplicationRunner seedUsers(UserRepository users, PasswordEncoder encoder,
                                @Value("${healthconnect.demo-password}") String password) {
        return args -> {
            if (users.count() > 0) return;
            String hash = encoder.encode(password);
            users.save(new AppUser("adm-0001", "admin@healthconnect.dev", "Jordan Admin", hash, AuthUser.ADMIN));
            users.save(new AppUser("prc-meera", "meera.iyer@healthconnect.dev", "Dr. Meera Iyer", hash, AuthUser.PRACTITIONER));
            users.save(new AppUser("prc-james", "james.okafor@healthconnect.dev", "Dr. James Okafor", hash, AuthUser.PRACTITIONER));
            users.save(new AppUser("prc-sofia", "sofia.lindqvist@healthconnect.dev", "Dr. Sofia Lindqvist", hash, AuthUser.PRACTITIONER));
            users.save(new AppUser("pat-alex", "alex.morgan@healthconnect.dev", "Alex Morgan", hash, AuthUser.PATIENT));
            users.save(new AppUser("pat-priya", "priya.shah@healthconnect.dev", "Priya Shah", hash, AuthUser.PATIENT));
        };
    }
}
