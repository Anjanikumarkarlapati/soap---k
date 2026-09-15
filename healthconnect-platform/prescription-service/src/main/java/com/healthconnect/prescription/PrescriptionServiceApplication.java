package com.healthconnect.prescription;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;

import java.util.List;
import java.util.Optional;

@SpringBootApplication
@EnableJpaRepositories(considerNestedRepositories = true)
public class PrescriptionServiceApplication {

    public static void main(String[] args) {
        SpringApplication.run(PrescriptionServiceApplication.class, args);
    }

    public interface PrescriptionRepository extends JpaRepository<Prescription, String> {
        Optional<Prescription> findByAppointmentId(String appointmentId);

        List<Prescription> findByPatientIdAndStatusOrderByFinalizedAtDesc(String patientId, Prescription.Status status);

        List<Prescription> findByPractitionerIdOrderByUpdatedAtDesc(String practitionerId);
    }
}
