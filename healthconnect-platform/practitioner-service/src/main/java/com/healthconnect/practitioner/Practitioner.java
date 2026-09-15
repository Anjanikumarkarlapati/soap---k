package com.healthconnect.practitioner;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Transient;

import java.time.Instant;

/** id equals the auth user id of the practitioner. */
@Entity
@Table(name = "practitioners")
public class Practitioner {

    @Id
    public String id;

    @Column(nullable = false)
    public String name;

    @Column(nullable = false)
    public String specialty;

    public String credentials;

    @Column(length = 2000)
    public String bio;

    /** Comma separated, e.g. "English, Hindi". */
    public String languages;

    public Integer yearsExperience;

    /** Only an admin can set this; the UI never shows unverified trust signals. */
    public boolean verified;

    @Column(nullable = false)
    public String status = "ACTIVE";

    public Instant createdAt = Instant.now();

    @Transient
    public Instant nextAvailable;

    protected Practitioner() {
    }

    public Practitioner(String id, String name, String specialty) {
        this.id = id;
        this.name = name;
        this.specialty = specialty;
    }
}
