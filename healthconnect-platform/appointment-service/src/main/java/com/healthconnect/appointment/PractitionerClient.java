package com.healthconnect.appointment;

import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.util.List;

@Component
public class PractitionerClient {

    public record Practitioner(String id, String name, String specialty, String status) {}

    public record Slot(String id, String practitionerId, Instant startTime, Instant endTime) {}

    private final RestClient http;

    public PractitionerClient(RestClient.Builder builder) {
        this.http = builder.baseUrl("http://PRACTITIONER-SERVICE").build();
    }

    public Practitioner profile(String id) {
        return http.get().uri("/api/practitioners/{id}", id).retrieve().body(Practitioner.class);
    }

    public List<Slot> availability(String id) {
        return http.get().uri("/api/practitioners/{id}/availability", id).retrieve().body(new ParameterizedTypeReference<>() {});
    }
}
