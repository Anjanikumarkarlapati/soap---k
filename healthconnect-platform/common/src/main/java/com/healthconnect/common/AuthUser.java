package com.healthconnect.common;

/** Identity carried in the JWT. Deliberately contains no medical data. */
public record AuthUser(String id, String name, String email, String role) {

    public static final String PATIENT = "PATIENT";
    public static final String PRACTITIONER = "PRACTITIONER";
    public static final String ADMIN = "ADMIN";

    public boolean is(String r) {
        return r.equals(role);
    }
}
