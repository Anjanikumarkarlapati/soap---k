package com.healthconnect.prescription;

import com.healthconnect.common.ApiException;
import com.healthconnect.prescription.Prescription.Item;
import com.healthconnect.common.Audit;
import com.healthconnect.common.AuthUser;
import com.healthconnect.prescription.PrescriptionServiceApplication.PrescriptionRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Set;

@Service
public class PrescriptionService {

    public record CreateRequest(@NotBlank String appointmentId, @Size(max = 2000) String notes,
                                @NotEmpty @Size(max = 30) List<@Valid Item> items) {}

    public record UpdateRequest(@Size(max = 2000) String notes, @NotEmpty @Size(max = 30) List<@Valid Item> items) {}

    private static final Set<String> ELIGIBLE = Set.of("IN_PROGRESS", "COMPLETED");

    private final PrescriptionRepository repo;
    private final AppointmentClient appointments;

    public PrescriptionService(PrescriptionRepository repo, AppointmentClient appointments) {
        this.repo = repo;
        this.appointments = appointments;
    }

    public Prescription create(AuthUser practitioner, CreateRequest req) {
        AppointmentClient.AppointmentRef appt = appointments.get(req.appointmentId());
        if (appt == null || !practitioner.id().equals(appt.practitionerId())) throw ApiException.forbidden();
        if (!ELIGIBLE.contains(appt.status())) {
            throw ApiException.invalidState("Prescriptions can only be created for an active or completed consultation.");
        }
        if (repo.findByAppointmentId(appt.id()).isPresent()) {
            throw ApiException.conflict("A prescription already exists for this consultation.");
        }
        Prescription p = new Prescription();
        p.appointmentId = appt.id();
        p.patientId = appt.patientId();
        p.patientName = appt.patientName();
        p.practitionerId = practitioner.id();
        p.practitionerName = practitioner.name();
        p.notes = req.notes();
        p.items.addAll(req.items());
        try {
            p = repo.saveAndFlush(p);
        } catch (DataIntegrityViolationException e) {
            throw ApiException.conflict("A prescription already exists for this consultation.");
        }
        Audit.record(practitioner, "CREATE", "prescription", p.id);
        return p;
    }

    @Transactional
    public Prescription update(AuthUser practitioner, String id, UpdateRequest req) {
        Prescription p = authored(practitioner, id);
        if (p.status != Prescription.Status.DRAFT) {
            throw ApiException.invalidState("Finalized prescriptions cannot be edited.");
        }
        p.notes = req.notes();
        p.items.clear();
        p.items.addAll(req.items());
        p.updatedAt = Instant.now();
        Audit.record(practitioner, "UPDATE", "prescription", p.id);
        return p;
    }

    @Transactional
    public Prescription finalizePrescription(AuthUser practitioner, String id) {
        Prescription p = authored(practitioner, id);
        if (p.status != Prescription.Status.DRAFT) {
            throw ApiException.invalidState("This prescription is already finalized.");
        }
        p.status = Prescription.Status.FINALIZED;
        p.finalizedAt = Instant.now();
        p.updatedAt = p.finalizedAt;
        Audit.record(practitioner, "FINALIZE", "prescription", p.id);
        return p;
    }

    public Prescription view(AuthUser user, String id) {
        return visible(user, repo.findById(id).orElseThrow(() -> ApiException.notFound("Prescription")));
    }

    public Prescription forAppointment(AuthUser user, String appointmentId) {
        return visible(user, repo.findByAppointmentId(appointmentId).orElseThrow(() -> ApiException.notFound("Prescription")));
    }

    public List<Prescription> mine(AuthUser user) {
        return switch (user.role()) {
            case AuthUser.PATIENT -> repo.findByPatientIdAndStatusOrderByFinalizedAtDesc(user.id(), Prescription.Status.FINALIZED);
            case AuthUser.PRACTITIONER -> repo.findByPractitionerIdOrderByUpdatedAtDesc(user.id());
            default -> repo.findAll();
        };
    }

    /** Patients only ever see finalized prescriptions; a draft looks exactly like "not issued". */
    private Prescription visible(AuthUser user, Prescription p) {
        boolean ok = user.is(AuthUser.ADMIN)
                || user.id().equals(p.practitionerId)
                || (user.id().equals(p.patientId) && p.status == Prescription.Status.FINALIZED);
        if (!ok) {
            if (user.id().equals(p.patientId)) throw ApiException.notFound("Prescription");
            throw ApiException.forbidden();
        }
        Audit.record(user, "READ", "prescription", p.id);
        return p;
    }

    private Prescription authored(AuthUser practitioner, String id) {
        Prescription p = repo.findById(id).orElseThrow(() -> ApiException.notFound("Prescription"));
        if (!practitioner.id().equals(p.practitionerId)) throw ApiException.forbidden();
        return p;
    }
}
