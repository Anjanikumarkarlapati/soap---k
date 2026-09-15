package com.healthconnect.prescription;

import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
public class AppointmentClient {

    public record AppointmentRef(String id, String patientId, String patientName,
                                 String practitionerId, String practitionerName, String status) {}

    private final RestClient http;

    public AppointmentClient(RestClient.Builder builder) {
        this.http = builder.baseUrl("http://APPOINTMENT-SERVICE").build();
    }

    /** Uses the caller's forwarded token, so the appointment service enforces participant access too. */
    public AppointmentRef get(String appointmentId) {
        return http.get().uri("/api/appointments/{id}", appointmentId).retrieve().body(AppointmentRef.class);
    }
}
