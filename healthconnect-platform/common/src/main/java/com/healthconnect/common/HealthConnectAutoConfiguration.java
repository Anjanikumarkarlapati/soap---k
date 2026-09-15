package com.healthconnect.common;

import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.security.servlet.SecurityAutoConfiguration;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.cloud.client.loadbalancer.LoadBalanced;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.core.Ordered;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.client.RestClient;

import java.time.Duration;

@AutoConfiguration(before = SecurityAutoConfiguration.class)
@EnableMethodSecurity
@Import(ApiExceptionHandler.class)
public class HealthConnectAutoConfiguration {

    @Bean
    JwtService jwtService(@Value("${healthconnect.jwt.secret}") String secret,
                          @Value("${healthconnect.jwt.issuer}") String issuer,
                          @Value("${healthconnect.jwt.ttl}") Duration ttl) {
        return new JwtService(secret, issuer, ttl);
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, JwtService jwt) throws Exception {
        return http
                .csrf(AbstractHttpConfigurer::disable) // stateless bearer tokens, no cookies
                .httpBasic(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(a -> a
                        .requestMatchers("/actuator/health", "/actuator/health/**", "/actuator/info",
                                "/api/auth/login", "/api/auth/register", "/error").permitAll()
                        .anyRequest().authenticated())
                .exceptionHandling(e -> e
                        .authenticationEntryPoint((req, res, ex) ->
                                ApiExceptionHandler.write(res, HttpStatus.UNAUTHORIZED, "Missing, invalid or expired token"))
                        .accessDeniedHandler((req, res, ex) ->
                                ApiExceptionHandler.write(res, HttpStatus.FORBIDDEN, "You do not have access to this record")))
                .addFilterBefore(new JwtAuthFilter(jwt), UsernamePasswordAuthenticationFilter.class)
                .build();
    }

    /** JWT is the only way in; this stops Boot from creating a default in-memory user. */
    @Bean
    AuthenticationManager noPasswordAuthentication() {
        return a -> {
            throw new BadCredentialsException("JWT authentication only");
        };
    }

    @Bean
    FilterRegistrationBean<CorrelationIdFilter> correlationIdFilter() {
        var bean = new FilterRegistrationBean<>(new CorrelationIdFilter());
        bean.setOrder(Ordered.HIGHEST_PRECEDENCE);
        return bean;
    }

    /** Service-to-service client: resolves logical Eureka names, forwards caller JWT + correlation ID, bounded timeouts. */
    @Bean
    @LoadBalanced
    RestClient.Builder loadBalancedRestClientBuilder() {
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(2));
        factory.setReadTimeout(Duration.ofSeconds(5));
        // ponytail: no automatic retries; downstream calls are GETs the user can retry. Add Resilience4j retry/circuit breaker under load.
        return RestClient.builder()
                .requestFactory(factory)
                .requestInterceptor((request, body, execution) -> {
                    var auth = SecurityContextHolder.getContext().getAuthentication();
                    if (auth != null && auth.getCredentials() instanceof String token) {
                        request.getHeaders().setBearerAuth(token);
                    }
                    String cid = MDC.get(CorrelationIdFilter.MDC_KEY);
                    if (cid != null) {
                        request.getHeaders().set(CorrelationIdFilter.HEADER, cid);
                    }
                    return execution.execute(request, body);
                });
    }
}
