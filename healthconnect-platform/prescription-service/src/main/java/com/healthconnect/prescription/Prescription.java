package com.healthconnect.prescription;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "prescriptions", indexes = {
        @Index(name = "ix_rx_patient", columnList = "patient_id"),
        @Index(name = "ix_rx_practitioner", columnList = "practitioner_id")})
public class Prescription {

    public enum Status {DRAFT, FINALIZED}

    @Id
    public String id = UUID.randomUUID().toString();

    /** One prescription per consultation. */
    @Column(nullable = false, unique = true)
    public String appointmentId;

    @Column(name = "patient_id", nullable = false)
    public String patientId;
    public String patientName;

    @Column(name = "practitioner_id", nullable = false)
    public String practitionerId;
    public String practitionerName;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    public Status status = Status.DRAFT;

    @Column(length = 2000)
    public String notes;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "prescription_items", joinColumns = @JoinColumn(name = "prescription_id"))
    @OrderColumn(name = "position")
    public List<Item> items = new ArrayList<>();

    public Instant createdAt = Instant.now();
    public Instant updatedAt = Instant.now();
    public Instant finalizedAt;

    @JsonIgnore
    @Version
    public long version;

    @Embeddable
    public static class Item {
        @NotBlank @Size(max = 120)
        public String medicineName;
        @NotBlank @Size(max = 80)
        public String dosage;
        @NotBlank @Size(max = 80)
        public String frequency;
        @NotBlank @Size(max = 80)
        public String duration;
        @Size(max = 500)
        public String instructions;
    }
}
