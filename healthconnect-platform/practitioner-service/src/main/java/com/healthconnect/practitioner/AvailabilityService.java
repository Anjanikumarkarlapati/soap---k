package com.healthconnect.practitioner;

import com.healthconnect.common.ApiException;
import com.healthconnect.practitioner.PractitionerServiceApplication.SlotRepository;
import jakarta.validation.constraints.NotNull;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@Service
class AvailabilityService {

    record SlotRequest(@NotNull Instant startTime, @NotNull Instant endTime) {}

    private final SlotRepository slots;
    private final TransactionTemplate tx;
    private final RestClient appointments;

    AvailabilityService(SlotRepository slots, TransactionTemplate tx, RestClient.Builder http) {
        this.slots = slots;
        this.tx = tx;
        this.appointments = http.baseUrl("http://APPOINTMENT-SERVICE").build();
    }

    List<Slot> future(String practitionerId) {
        return slots.findByPractitionerIdAndStartTimeAfterOrderByStartTime(practitionerId, Instant.now());
    }

    /** Replaces future availability with {@code wanted}. Slots that already have a booking cannot be removed. */
    List<Slot> replace(String practitionerId, List<SlotRequest> wanted) {
        validate(wanted);
        List<Slot> current = future(practitionerId);
        Set<String> wantedKeys = wanted.stream().map(w -> key(w.startTime(), w.endTime())).collect(Collectors.toSet());
        Set<String> currentKeys = current.stream().map(s -> key(s.startTime, s.endTime)).collect(Collectors.toSet());

        List<Slot> removed = current.stream().filter(s -> !wantedKeys.contains(key(s.startTime, s.endTime))).toList();
        if (!removed.isEmpty()) {
            List<String> booked = appointments.get()
                    .uri("/api/appointments/booked?practitionerId={id}", practitionerId)
                    .retrieve().body(new ParameterizedTypeReference<>() {});
            if (booked != null && removed.stream().anyMatch(s -> booked.contains(s.id))) {
                throw ApiException.conflict("Booked slots cannot be removed. Cancel or reschedule those appointments first.");
            }
        }
        List<Slot> added = wanted.stream()
                .filter(w -> !currentKeys.contains(key(w.startTime(), w.endTime())))
                .map(w -> new Slot(practitionerId, w.startTime(), w.endTime()))
                .toList();
        // ponytail: a booking that lands between the check above and this delete keeps its own times; acceptable at MVP scale
        tx.executeWithoutResult(status -> {
            slots.deleteAll(removed);
            slots.flush();
            slots.saveAll(added);
        });
        return future(practitionerId);
    }

    private static void validate(List<SlotRequest> wanted) {
        Instant now = Instant.now();
        List<SlotRequest> sorted = wanted.stream().sorted(Comparator.comparing(SlotRequest::startTime)).toList();
        for (int i = 0; i < sorted.size(); i++) {
            SlotRequest s = sorted.get(i);
            Duration length = Duration.between(s.startTime(), s.endTime());
            if (!s.startTime().isAfter(now)) throw ApiException.badRequest("Availability must be in the future");
            if (length.compareTo(Duration.ofMinutes(10)) < 0 || length.compareTo(Duration.ofHours(4)) > 0) {
                throw ApiException.badRequest("Each slot must be between 10 minutes and 4 hours long");
            }
            if (i > 0 && s.startTime().isBefore(sorted.get(i - 1).endTime())) {
                throw ApiException.badRequest("Availability slots must not overlap");
            }
        }
    }

    private static String key(Instant start, Instant end) {
        return start.toEpochMilli() + "|" + end.toEpochMilli();
    }
}
