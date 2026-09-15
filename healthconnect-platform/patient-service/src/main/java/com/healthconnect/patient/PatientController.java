package com.healthconnect.patient;

import com.healthconnect.common.ApiException;
import com.healthconnect.common.Audit;
import com.healthconnect.common.AuthUser;
import com.healthconnect.patient.PatientServiceApplication.PatientRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Past;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClient;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/patients")
class PatientController {

    record ProfileUpdate(@NotBlank @Size(max = 100) String name,
                         @Size(max = 30) @Pattern(regexp = "^[0-9+()\\-\\s]*$", message = "must be a phone number") String phone,
                         @Past LocalDate dateOfBirth) {}

    record CreatePatient(@NotBlank @Size(max = 64) String userId, @NotBlank @Size(max = 100) String name,
                         @Email String email, @Size(max = 30) String phone, @Past LocalDate dateOfBirth) {}

    private final PatientRepository patients;
    private final AppointmentLookup appointments;

    PatientController(PatientRepository patients, AppointmentLookup appointments) {
        this.patients = patients;
        this.appointments = appointments;
    }

    @GetMapping("/me")
    @PreAuthorize("hasRole('PATIENT')")
    Patient me(@AuthenticationPrincipal AuthUser me) {
        return patients.findById(me.id()).orElseGet(() -> patients.save(new Patient(me.id(), me.name(), me.email())));
    }

    @PutMapping("/me")
    @PreAuthorize("hasRole('PATIENT')")
    Patient updateMe(@AuthenticationPrincipal AuthUser me, @Valid @RequestBody ProfileUpdate req) {
        Patient p = me(me);
        p.name = req.name().trim();
        p.phone = req.phone();
        p.dateOfBirth = req.dateOfBirth();
        Audit.record(me, "UPDATE", "patient", p.id);
        return patients.save(p);
    }

    /** Least privilege: self, admin, or a practitioner who has an appointment with this patient. */
    @GetMapping("/{id}")
    Patient get(@AuthenticationPrincipal AuthUser me, @PathVariable String id) {
        boolean allowed = me.is(AuthUser.ADMIN) || me.id().equals(id)
                || (me.is(AuthUser.PRACTITIONER) && appointments.practitionerHasPatient(id));
        if (!allowed) throw ApiException.forbidden();
        Patient p = patients.findById(id).orElseThrow(() -> ApiException.notFound("Patient"));
        Audit.record(me, "READ", "patient", id);
        return p;
    }

    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    List<Patient> list(@AuthenticationPrincipal AuthUser me) {
        Audit.record(me, "LIST", "patient", "*");
        return patients.findAll();
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    Patient create(@AuthenticationPrincipal AuthUser me, @Valid @RequestBody CreatePatient req) {
        if (patients.existsById(req.userId())) throw ApiException.conflict("A patient profile already exists for this account");
        Patient p = new Patient(req.userId(), req.name().trim(), req.email());
        p.phone = req.phone();
        p.dateOfBirth = req.dateOfBirth();
        Audit.record(me, "CREATE", "patient", p.id);
        return patients.save(p);
    }

    @Component
    static class AppointmentLookup {
        private final RestClient http;

        AppointmentLookup(RestClient.Builder builder) {
            this.http = builder.baseUrl("http://APPOINTMENT-SERVICE").build();
        }

        /** Calls with the practitioner's own token, so the appointment service only returns their appointments. */
        boolean practitionerHasPatient(String patientId) {
            List<Map<String, Object>> mine = http.get().uri("/api/appointments/me").retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            return mine != null && mine.stream().anyMatch(a -> patientId.equals(a.get("patientId")));
        }
    }
}
