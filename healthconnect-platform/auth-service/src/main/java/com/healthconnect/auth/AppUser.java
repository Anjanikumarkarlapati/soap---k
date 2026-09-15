package com.healthconnect.auth;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "users")
public class AppUser {

    @Id
    public String id = UUID.randomUUID().toString();

    @Column(nullable = false, unique = true)
    public String email;

    @Column(nullable = false)
    public String name;

    @Column(nullable = false)
    public String passwordHash;

    @Column(nullable = false)
    public String role;

    public boolean active = true;

    public Instant createdAt = Instant.now();

    protected AppUser() {
    }

    public AppUser(String id, String email, String name, String passwordHash, String role) {
        if (id != null) this.id = id;
        this.email = email.toLowerCase();
        this.name = name;
        this.passwordHash = passwordHash;
        this.role = role;
    }
}
