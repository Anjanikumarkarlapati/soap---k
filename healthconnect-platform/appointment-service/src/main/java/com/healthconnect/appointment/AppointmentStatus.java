package com.healthconnect.appointment;

/** PENDING → CONFIRMED → IN_PROGRESS → COMPLETED, with CANCELLED / FAILED as explicit exits. */
public enum AppointmentStatus {
    PENDING, CONFIRMED, IN_PROGRESS, COMPLETED, CANCELLED, FAILED;

    public boolean canMoveTo(AppointmentStatus next) {
        return switch (this) {
            case PENDING -> next == CONFIRMED || next == CANCELLED || next == FAILED;
            case CONFIRMED -> next == IN_PROGRESS || next == CANCELLED;
            case IN_PROGRESS -> next == COMPLETED;
            case COMPLETED, CANCELLED, FAILED -> false;
        };
    }
}
