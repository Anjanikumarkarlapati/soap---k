package com.healthconnect.appointment;

import com.healthconnect.common.ApiException;
import com.healthconnect.common.Audit;
import com.healthconnect.common.AuthUser;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Service
public class AppointmentService {

    public record BookRequest(@NotBlank String practitionerId, @NotBlank String slotId, @Size(max = 500) String reason) {}

    private static final String SLOT_TAKEN = "This time is no longer available. Please choose another slot.";

    private final AppointmentRepository repo;
    private final PractitionerClient practitioners;
    private final Duration cancelCutoff;
    private final Duration joinWindow;

    public AppointmentService(AppointmentRepository repo, PractitionerClient practitioners,
                              @Value("${healthconnect.booking.cancel-cutoff}") Duration cancelCutoff,
                              @Value("${healthconnect.booking.join-window}") Duration joinWindow) {
        this.repo = repo;
        this.practitioners = practitioners;
        this.cancelCutoff = cancelCutoff;
        this.joinWindow = joinWindow;
    }

    /**
     * Not @Transactional on purpose: remote validation happens outside any DB transaction, and the
     * insert runs in its own short transaction so a unique-key violation can be translated into 409.
     */
    public Appointment book(AuthUser patient, BookRequest req, String idempotencyKey) {
        if (idempotencyKey != null) {
            Optional<Appointment> replay = repo.findByPatientIdAndIdempotencyKey(patient.id(), idempotencyKey);
            if (replay.isPresent()) return replay.get();
        }
        PractitionerClient.Practitioner practitioner = practitioners.profile(req.practitionerId());
        if (practitioner == null || !"ACTIVE".equals(practitioner.status())) {
            throw ApiException.conflict("This practitioner is not accepting appointments.");
        }
        PractitionerClient.Slot slot = openSlot(req.practitionerId(), req.slotId());
        if (repo.patientHasOverlap(patient.id(), slot.startTime(), slot.endTime(), "")) {
            throw ApiException.conflict("You already have an appointment at this time.");
        }

        Appointment a = new Appointment();
        a.patientId = patient.id();
        a.patientName = patient.name();
        a.practitionerId = practitioner.id();
        a.practitionerName = practitioner.name();
        a.specialty = practitioner.specialty();
        a.slotId = slot.id();
        a.startTime = slot.startTime();
        a.endTime = slot.endTime();
        a.reason = req.reason();
        a.status = AppointmentStatus.CONFIRMED;
        a.roomId = UUID.randomUUID().toString();
        a.idempotencyKey = idempotencyKey;
        a.hold();
        try {
            a = repo.saveAndFlush(a);
        } catch (DataIntegrityViolationException e) {
            if (idempotencyKey != null) {
                Optional<Appointment> replay = repo.findByPatientIdAndIdempotencyKey(patient.id(), idempotencyKey);
                if (replay.isPresent()) return replay.get();
            }
            throw ApiException.conflict(SLOT_TAKEN);
        }
        Audit.record(patient, "BOOK", "appointment", a.id);
        return a;
    }

    /** Moves the appointment to a new slot in one row update; the unique keys make it atomic. */
    public Appointment reschedule(AuthUser user, String id, String newSlotId) {
        Appointment a = accessible(user, id);
        if (user.is(AuthUser.ADMIN)) throw ApiException.forbidden();
        if (a.status != AppointmentStatus.CONFIRMED) {
            throw ApiException.invalidState("Only confirmed appointments can be rescheduled.");
        }
        PractitionerClient.Slot slot = openSlot(a.practitionerId, newSlotId);
        if (repo.patientHasOverlap(a.patientId, slot.startTime(), slot.endTime(), a.id)) {
            throw ApiException.conflict("The patient already has an appointment at this time.");
        }
        a.slotId = slot.id();
        a.startTime = slot.startTime();
        a.endTime = slot.endTime();
        a.rescheduled = true;
        a.hold();
        try {
            a = repo.saveAndFlush(a);
        } catch (DataIntegrityViolationException e) {
            throw ApiException.conflict(SLOT_TAKEN);
        }
        Audit.record(user, "RESCHEDULE", "appointment", a.id);
        return a;
    }

    @Transactional
    public Appointment cancel(AuthUser user, String id, String reason) {
        Appointment a = accessible(user, id);
        transition(a, AppointmentStatus.CANCELLED);
        if (user.is(AuthUser.PATIENT) && Instant.now().isAfter(a.startTime.minus(cancelCutoff))) {
            throw ApiException.invalidState("Appointments can only be cancelled up to " + cancelCutoff.toMinutes()
                    + " minutes before they start. Please contact your practitioner.");
        }
        a.status = AppointmentStatus.CANCELLED;
        a.cancelledAt = Instant.now();
        a.cancelReason = reason;
        a.release();
        Audit.record(user, "CANCEL", "appointment", a.id);
        return a;
    }

    @Transactional
    public Appointment start(AuthUser user, String id) {
        Appointment a = participant(user, id);
        if (a.status == AppointmentStatus.IN_PROGRESS) return a; // second participant joining
        transition(a, AppointmentStatus.IN_PROGRESS);
        Instant now = Instant.now();
        if (now.isBefore(a.startTime.minus(joinWindow))) {
            throw ApiException.invalidState("The consultation room opens " + joinWindow.toMinutes() + " minutes before the appointment.");
        }
        if (now.isAfter(a.endTime)) {
            throw ApiException.invalidState("This appointment time has passed.");
        }
        a.status = AppointmentStatus.IN_PROGRESS;
        a.startedAt = now;
        Audit.record(user, "START_CONSULTATION", "appointment", a.id);
        return a;
    }

    @Transactional
    public Appointment complete(AuthUser user, String id, String summary) {
        Appointment a = participant(user, id);
        if (!a.practitionerId.equals(user.id())) throw ApiException.forbidden();
        transition(a, AppointmentStatus.COMPLETED);
        a.status = AppointmentStatus.COMPLETED;
        a.completedAt = Instant.now();
        a.summary = summary;
        Audit.record(user, "COMPLETE_CONSULTATION", "appointment", a.id);
        return a;
    }

    public Map<String, Object> room(AuthUser user, String id) {
        Appointment a = participant(user, id);
        if (a.status != AppointmentStatus.CONFIRMED && a.status != AppointmentStatus.IN_PROGRESS) {
            throw ApiException.invalidState("This consultation is no longer active.");
        }
        Audit.record(user, "ROOM_ACCESS", "appointment", a.id);
        return Map.of("appointmentId", a.id, "roomId", a.roomId, "status", a.status,
                "opensAt", a.startTime.minus(joinWindow), "closesAt", a.endTime);
    }

    public Appointment get(AuthUser user, String id) {
        Appointment a = accessible(user, id);
        Audit.record(user, "READ", "appointment", a.id);
        return a;
    }

    public List<Appointment> mine(AuthUser user) {
        return switch (user.role()) {
            case AuthUser.PATIENT -> repo.findByPatientIdOrderByStartTimeDesc(user.id());
            case AuthUser.PRACTITIONER -> repo.findByPractitionerIdOrderByStartTimeDesc(user.id());
            default -> repo.findAllByOrderByStartTimeDesc();
        };
    }

    public List<String> bookedSlotIds(String practitionerId) {
        return repo.bookedSlotIds(practitionerId);
    }

    private PractitionerClient.Slot openSlot(String practitionerId, String slotId) {
        PractitionerClient.Slot slot = practitioners.availability(practitionerId).stream()
                .filter(s -> s.id().equals(slotId))
                .findFirst()
                .orElseThrow(() -> ApiException.conflict(SLOT_TAKEN));
        if (!slot.startTime().isAfter(Instant.now())) throw ApiException.conflict(SLOT_TAKEN);
        return slot;
    }

    private Appointment accessible(AuthUser user, String id) {
        Appointment a = repo.findById(id).orElseThrow(() -> ApiException.notFound("Appointment"));
        if (user.is(AuthUser.ADMIN) || user.id().equals(a.patientId) || user.id().equals(a.practitionerId)) return a;
        throw ApiException.forbidden();
    }

    /** Consultation actions are for the two participants only, never admins. */
    private Appointment participant(AuthUser user, String id) {
        Appointment a = repo.findById(id).orElseThrow(() -> ApiException.notFound("Appointment"));
        if (user.id().equals(a.patientId) || user.id().equals(a.practitionerId)) return a;
        throw ApiException.forbidden();
    }

    private static void transition(Appointment a, AppointmentStatus next) {
        if (!a.status.canMoveTo(next)) {
            throw ApiException.invalidState("Cannot change an appointment from " + a.status + " to " + next + ".");
        }
    }
}
