package com.healthconnect.appointment;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;

import java.time.Instant;
import java.util.UUID;

/**
 * Double-booking protection lives in the database: slot_key and patient_key are unique while an
 * appointment holds its time, and are nulled on cancellation so the time can be booked again.
 */
@Entity
@Table(name = "appointments",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_practitioner_slot", columnNames = "slot_key"),
                @UniqueConstraint(name = "uk_patient_time", columnNames = "patient_key"),
                @UniqueConstraint(name = "uk_idempotency", columnNames = {"patient_id", "idempotency_key"})},
        indexes = {
                @Index(name = "ix_appt_patient", columnList = "patient_id"),
                @Index(name = "ix_appt_practitioner", columnList = "practitioner_id")})
public class Appointment {

    @Id
    public String id = UUID.randomUUID().toString();

    @Column(name = "patient_id", nullable = false)
    public String patientId;
    public String patientName;

    @Column(name = "practitioner_id", nullable = false)
    public String practitionerId;
    public String practitionerName;
    public String specialty;

    public String slotId;

    @Column(nullable = false)
    public Instant startTime;

    @Column(nullable = false)
    public Instant endTime;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    public AppointmentStatus status;

    public boolean rescheduled;

    /** Opaque consultation room reference handed to the video provider. */
    public String roomId;

    @Column(length = 500)
    public String reason;

    @Column(length = 4000)
    public String summary;

    @Column(length = 300)
    public String cancelReason;

    public Instant createdAt = Instant.now();
    public Instant startedAt;
    public Instant completedAt;
    public Instant cancelledAt;

    @JsonIgnore
    @Column(name = "slot_key")
    public String slotKey;

    @JsonIgnore
    @Column(name = "patient_key")
    public String patientKey;

    @JsonIgnore
    @Column(name = "idempotency_key", length = 100)
    public String idempotencyKey;

    @JsonIgnore
    @Version
    public long version;

    void hold() {
        slotKey = practitionerId + "|" + startTime.toEpochMilli();
        patientKey = patientId + "|" + startTime.toEpochMilli();
    }

    void release() {
        slotKey = null;
        patientKey = null;
    }
}
