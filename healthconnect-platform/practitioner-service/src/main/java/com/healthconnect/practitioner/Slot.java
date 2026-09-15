package com.healthconnect.practitioner;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import java.time.Instant;
import java.util.UUID;

/** Open availability. Whether a slot is booked is owned by the appointment service. */
@Entity
@Table(name = "availability_slots",
        uniqueConstraints = @UniqueConstraint(name = "uk_slot_start", columnNames = {"practitioner_id", "start_time"}),
        indexes = @Index(name = "ix_slot_practitioner", columnList = "practitioner_id,start_time"))
public class Slot {

    @Id
    public String id = UUID.randomUUID().toString();

    @Column(name = "practitioner_id", nullable = false)
    public String practitionerId;

    @Column(name = "start_time", nullable = false)
    public Instant startTime;

    @Column(nullable = false)
    public Instant endTime;

    protected Slot() {
    }

    public Slot(String practitionerId, Instant startTime, Instant endTime) {
        this.practitionerId = practitionerId;
        this.startTime = startTime;
        this.endTime = endTime;
    }
}
