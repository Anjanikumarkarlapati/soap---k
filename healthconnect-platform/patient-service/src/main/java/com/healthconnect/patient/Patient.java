package com.healthconnect.patient;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.time.LocalDate;

/** id equals the auth user id, so tokens map to profiles without a lookup. */
@Entity
@Table(name = "patients")
public class Patient {

    @Id
    public String id;

    @Column(nullable = false)
    public String name;

    public String email;

    public String phone;

    public LocalDate dateOfBirth;

    @Column(nullable = false)
    public String status = "ACTIVE";

    public Instant createdAt = Instant.now();

    protected Patient() {
    }

    public Patient(String id, String name, String email) {
        this.id = id;
        this.name = name;
        this.email = email;
    }
}
