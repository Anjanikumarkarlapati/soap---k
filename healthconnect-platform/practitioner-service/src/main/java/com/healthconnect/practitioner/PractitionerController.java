package com.healthconnect.practitioner;

import com.healthconnect.common.ApiException;
import com.healthconnect.practitioner.AvailabilityService.SlotRequest;
import com.healthconnect.common.Audit;
import com.healthconnect.common.AuthUser;
import com.healthconnect.practitioner.PractitionerServiceApplication.PractitionerRepository;
import com.healthconnect.practitioner.PractitionerServiceApplication.SlotRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.Locale;

@RestController
@RequestMapping("/api/practitioners")
class PractitionerController {

    record ProfileRequest(@Size(max = 64) String userId,
                          @NotBlank @Size(max = 100) String name,
                          @NotBlank @Size(max = 80) String specialty,
                          @Size(max = 200) String credentials,
                          @Size(max = 2000) String bio,
                          @Size(max = 200) String languages,
                          @Min(0) @Max(70) Integer yearsExperience,
                          Boolean verified) {}

    record AvailabilityRequest(@NotNull @Size(max = 500) List<@Valid SlotRequest> slots) {}

    private final PractitionerRepository practitioners;
    private final SlotRepository slots;
    private final AvailabilityService availability;

    PractitionerController(PractitionerRepository practitioners, SlotRepository slots, AvailabilityService availability) {
        this.practitioners = practitioners;
        this.slots = slots;
        this.availability = availability;
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('PRACTITIONER','ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    Practitioner create(@AuthenticationPrincipal AuthUser me, @Valid @RequestBody ProfileRequest req) {
        String id = me.is(AuthUser.ADMIN) ? req.userId() : me.id();
        if (id == null || id.isBlank()) throw ApiException.badRequest("userId: is required");
        if (practitioners.existsById(id)) throw ApiException.conflict("A practitioner profile already exists for this account");
        Practitioner p = apply(new Practitioner(id, req.name(), req.specialty()), req, me);
        Audit.record(me, "CREATE", "practitioner", id);
        return practitioners.save(p);
    }

    @GetMapping
    List<Practitioner> search(@AuthenticationPrincipal AuthUser me,
                              @RequestParam(required = false) String q,
                              @RequestParam(required = false) String specialty,
                              @RequestParam(defaultValue = "false") boolean all) {
        String needle = q == null ? "" : q.trim().toLowerCase(Locale.ROOT);
        Instant now = Instant.now();
        // ponytail: in-memory filter over the directory; move to a DB query with paging once it holds thousands of providers
        return practitioners.findAll().stream()
                .filter(p -> (all && me.is(AuthUser.ADMIN)) || "ACTIVE".equals(p.status))
                .filter(p -> specialty == null || specialty.isBlank() || p.specialty.equalsIgnoreCase(specialty))
                .filter(p -> needle.isEmpty() || (p.name + " " + p.specialty + " " + p.languages).toLowerCase(Locale.ROOT).contains(needle))
                .peek(p -> p.nextAvailable = slots.findFirstByPractitionerIdAndStartTimeAfterOrderByStartTime(p.id, now)
                        .map(s -> s.startTime).orElse(null))
                .toList();
    }

    @GetMapping("/{id}")
    Practitioner get(@AuthenticationPrincipal AuthUser me, @PathVariable String id) {
        Practitioner p = practitioners.findById(id)
                .filter(x -> "ACTIVE".equals(x.status) || me.is(AuthUser.ADMIN) || me.id().equals(x.id))
                .orElseThrow(() -> ApiException.notFound("Practitioner"));
        p.nextAvailable = slots.findFirstByPractitionerIdAndStartTimeAfterOrderByStartTime(id, Instant.now())
                .map(s -> s.startTime).orElse(null);
        return p;
    }

    @PutMapping("/{id}")
    Practitioner update(@AuthenticationPrincipal AuthUser me, @PathVariable String id, @Valid @RequestBody ProfileRequest req) {
        requireOwnerOrAdmin(me, id);
        Practitioner p = practitioners.findById(id).orElseThrow(() -> ApiException.notFound("Practitioner"));
        apply(p, req, me);
        Audit.record(me, "UPDATE", "practitioner", id);
        return practitioners.save(p);
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void deactivate(@AuthenticationPrincipal AuthUser me, @PathVariable String id) {
        Practitioner p = practitioners.findById(id).orElseThrow(() -> ApiException.notFound("Practitioner"));
        p.status = "INACTIVE";
        practitioners.save(p);
        Audit.record(me, "DEACTIVATE", "practitioner", id);
    }

    @GetMapping("/{id}/availability")
    List<Slot> getAvailability(@PathVariable String id) {
        return availability.future(id);
    }

    @PutMapping("/{id}/availability")
    List<Slot> setAvailability(@AuthenticationPrincipal AuthUser me, @PathVariable String id,
                               @Valid @RequestBody AvailabilityRequest req) {
        requireOwnerOrAdmin(me, id);
        if (!practitioners.existsById(id)) throw ApiException.notFound("Practitioner");
        List<Slot> result = availability.replace(id, req.slots());
        Audit.record(me, "UPDATE_AVAILABILITY", "practitioner", id);
        return result;
    }

    private static void requireOwnerOrAdmin(AuthUser me, String id) {
        if (!me.is(AuthUser.ADMIN) && !(me.is(AuthUser.PRACTITIONER) && me.id().equals(id))) throw ApiException.forbidden();
    }

    private static Practitioner apply(Practitioner p, ProfileRequest req, AuthUser me) {
        p.name = req.name().trim();
        p.specialty = req.specialty().trim();
        p.credentials = req.credentials();
        p.bio = req.bio();
        p.languages = req.languages();
        p.yearsExperience = req.yearsExperience();
        if (me.is(AuthUser.ADMIN) && req.verified() != null) p.verified = req.verified();
        return p;
    }
}
