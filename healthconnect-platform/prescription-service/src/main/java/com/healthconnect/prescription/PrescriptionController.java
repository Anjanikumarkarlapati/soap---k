package com.healthconnect.prescription;

import com.healthconnect.common.AuthUser;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
class PrescriptionController {

    private final PrescriptionService service;

    PrescriptionController(PrescriptionService service) {
        this.service = service;
    }

    @PostMapping("/api/prescriptions")
    @PreAuthorize("hasRole('PRACTITIONER')")
    @ResponseStatus(HttpStatus.CREATED)
    Prescription create(@AuthenticationPrincipal AuthUser me, @Valid @RequestBody PrescriptionService.CreateRequest req) {
        return service.create(me, req);
    }

    @GetMapping("/api/prescriptions/me")
    List<Prescription> mine(@AuthenticationPrincipal AuthUser me) {
        return service.mine(me);
    }

    @GetMapping("/api/prescriptions/{id}")
    Prescription get(@AuthenticationPrincipal AuthUser me, @PathVariable String id) {
        return service.view(me, id);
    }

    @PutMapping("/api/prescriptions/{id}")
    @PreAuthorize("hasRole('PRACTITIONER')")
    Prescription update(@AuthenticationPrincipal AuthUser me, @PathVariable String id,
                        @Valid @RequestBody PrescriptionService.UpdateRequest req) {
        return service.update(me, id, req);
    }

    @PostMapping("/api/prescriptions/{id}/finalize")
    @PreAuthorize("hasRole('PRACTITIONER')")
    Prescription finalizePrescription(@AuthenticationPrincipal AuthUser me, @PathVariable String id) {
        return service.finalizePrescription(me, id);
    }

    @GetMapping("/api/appointments/{appointmentId}/prescription")
    Prescription forAppointment(@AuthenticationPrincipal AuthUser me, @PathVariable String appointmentId) {
        return service.forAppointment(me, appointmentId);
    }
}
