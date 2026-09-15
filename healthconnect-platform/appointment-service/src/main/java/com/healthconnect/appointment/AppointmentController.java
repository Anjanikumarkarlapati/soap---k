package com.healthconnect.appointment;

import com.healthconnect.common.ApiException;
import com.healthconnect.common.AuthUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/appointments")
class AppointmentController {

    record CancelRequest(@Size(max = 300) String reason) {}

    record RescheduleRequest(@NotBlank String slotId) {}

    record CompleteRequest(@Size(max = 4000) String summary) {}

    private final AppointmentService service;

    AppointmentController(AppointmentService service) {
        this.service = service;
    }

    @PostMapping
    @PreAuthorize("hasRole('PATIENT')")
    @ResponseStatus(HttpStatus.CREATED)
    Appointment book(@AuthenticationPrincipal AuthUser me, @Valid @RequestBody AppointmentService.BookRequest req,
                     @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey) {
        if (idempotencyKey != null && (idempotencyKey.isBlank() || idempotencyKey.length() > 100)) {
            throw ApiException.badRequest("Idempotency-Key must be 1-100 characters");
        }
        return service.book(me, req, idempotencyKey);
    }

    @GetMapping("/me")
    List<Appointment> mine(@AuthenticationPrincipal AuthUser me) {
        return service.mine(me);
    }

    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    List<Appointment> all(@AuthenticationPrincipal AuthUser me, @RequestParam(required = false) AppointmentStatus status) {
        return service.mine(me).stream().filter(a -> status == null || a.status == status).toList();
    }

    /** Slot IDs only, so availability can be shown without exposing who booked them. */
    @GetMapping("/booked")
    List<String> booked(@RequestParam String practitionerId) {
        return service.bookedSlotIds(practitionerId);
    }

    @GetMapping("/{id}")
    Appointment get(@AuthenticationPrincipal AuthUser me, @PathVariable String id) {
        return service.get(me, id);
    }

    @PutMapping("/{id}/cancel")
    Appointment cancel(@AuthenticationPrincipal AuthUser me, @PathVariable String id,
                       @Valid @RequestBody(required = false) CancelRequest req) {
        return service.cancel(me, id, req == null ? null : req.reason());
    }

    @PutMapping("/{id}/reschedule")
    @PreAuthorize("hasAnyRole('PATIENT','PRACTITIONER')")
    Appointment reschedule(@AuthenticationPrincipal AuthUser me, @PathVariable String id, @Valid @RequestBody RescheduleRequest req) {
        return service.reschedule(me, id, req.slotId());
    }

    @PostMapping("/{id}/start")
    Appointment start(@AuthenticationPrincipal AuthUser me, @PathVariable String id) {
        return service.start(me, id);
    }

    @PostMapping("/{id}/complete")
    @PreAuthorize("hasRole('PRACTITIONER')")
    Appointment complete(@AuthenticationPrincipal AuthUser me, @PathVariable String id,
                         @Valid @RequestBody(required = false) CompleteRequest req) {
        return service.complete(me, id, req == null ? null : req.summary());
    }

    @GetMapping("/{id}/room")
    Map<String, Object> room(@AuthenticationPrincipal AuthUser me, @PathVariable String id) {
        return service.room(me, id);
    }
}
