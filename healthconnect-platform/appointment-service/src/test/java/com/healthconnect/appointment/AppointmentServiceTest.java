package com.healthconnect.appointment;

import com.healthconnect.common.ApiException;
import com.healthconnect.common.AuthUser;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

@SpringBootTest(properties = {"eureka.client.enabled=false", "spring.cloud.discovery.enabled=false"})
class AppointmentServiceTest {

    @Autowired
    AppointmentService service;
    @Autowired
    AppointmentRepository repo;
    @MockitoBean
    PractitionerClient practitioners;

    final Instant soon = Instant.now().plus(10, ChronoUnit.MINUTES).truncatedTo(ChronoUnit.SECONDS);
    final Instant tomorrow = Instant.now().plus(1, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
    final AuthUser doctor = new AuthUser("prc-1", "Dr. Test", "doc@test", AuthUser.PRACTITIONER);

    @BeforeEach
    void setUp() {
        repo.deleteAll();
        when(practitioners.profile("prc-1")).thenReturn(new PractitionerClient.Practitioner("prc-1", "Dr. Test", "General", "ACTIVE"));
        when(practitioners.availability("prc-1")).thenReturn(List.of(
                new PractitionerClient.Slot("slot-soon", "prc-1", soon, soon.plus(30, ChronoUnit.MINUTES)),
                new PractitionerClient.Slot("slot-tomorrow", "prc-1", tomorrow, tomorrow.plus(30, ChronoUnit.MINUTES)),
                new PractitionerClient.Slot("slot-tomorrow-2", "prc-1", tomorrow.plus(30, ChronoUnit.MINUTES), tomorrow.plus(60, ChronoUnit.MINUTES))));
    }

    static AuthUser patient(String id) {
        return new AuthUser(id, "Patient " + id, id + "@test", AuthUser.PATIENT);
    }

    static AppointmentService.BookRequest slot(String slotId) {
        return new AppointmentService.BookRequest("prc-1", slotId, null);
    }

    @Test
    void concurrentBookingsForSameSlotProduceExactlyOneAppointment() throws Exception {
        int n = 24;
        ExecutorService pool = Executors.newFixedThreadPool(n);
        CountDownLatch go = new CountDownLatch(1);
        List<Future<Boolean>> results = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            AuthUser p = patient("pat-" + i);
            results.add(pool.submit(() -> {
                go.await();
                try {
                    service.book(p, slot("slot-tomorrow"), null);
                    return true;
                } catch (ApiException e) {
                    assertThat(e.status()).isEqualTo(HttpStatus.CONFLICT);
                    return false;
                }
            }));
        }
        go.countDown();
        int successes = 0;
        for (Future<Boolean> f : results) if (f.get()) successes++;
        pool.shutdown();

        assertThat(successes).isEqualTo(1);
        assertThat(repo.count()).isEqualTo(1);
    }

    @Test
    void retryWithSameIdempotencyKeyReturnsSameAppointment() {
        Appointment first = service.book(patient("pat-a"), slot("slot-tomorrow"), "key-1");
        Appointment retry = service.book(patient("pat-a"), slot("slot-tomorrow"), "key-1");
        assertThat(retry.id).isEqualTo(first.id);
        assertThat(repo.count()).isEqualTo(1);
    }

    @Test
    void patientCannotHoldTwoAppointmentsAtTheSameTime() {
        when(practitioners.profile("prc-2")).thenReturn(new PractitionerClient.Practitioner("prc-2", "Dr. Two", "Derm", "ACTIVE"));
        when(practitioners.availability("prc-2")).thenReturn(List.of(
                new PractitionerClient.Slot("other", "prc-2", tomorrow, tomorrow.plus(30, ChronoUnit.MINUTES))));
        service.book(patient("pat-a"), slot("slot-tomorrow"), null);
        assertThatThrownBy(() -> service.book(patient("pat-a"), new AppointmentService.BookRequest("prc-2", "other", null), null))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.status()).isEqualTo(HttpStatus.CONFLICT));
    }

    @Test
    void cancellationReleasesSlotForRebooking() {
        Appointment a = service.book(patient("pat-a"), slot("slot-tomorrow"), null);
        service.cancel(patient("pat-a"), a.id, "Feeling better");
        Appointment b = service.book(patient("pat-b"), slot("slot-tomorrow"), null);
        assertThat(b.status).isEqualTo(AppointmentStatus.CONFIRMED);
    }

    @Test
    void rescheduleIntoTakenSlotConflictsAndKeepsOriginal() {
        Appointment a = service.book(patient("pat-a"), slot("slot-tomorrow"), null);
        service.book(patient("pat-b"), slot("slot-tomorrow-2"), null);
        assertThatThrownBy(() -> service.reschedule(patient("pat-a"), a.id, "slot-tomorrow-2"))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.status()).isEqualTo(HttpStatus.CONFLICT));
        assertThat(repo.findById(a.id).orElseThrow().slotId).isEqualTo("slot-tomorrow");
    }

    @Test
    void consultationLifecycleAndInvalidTransitions() {
        Appointment a = service.book(patient("pat-a"), slot("slot-soon"), null);
        assertThatThrownBy(() -> service.complete(doctor, a.id, "notes"))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.status()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY));

        assertThat(service.start(patient("pat-a"), a.id).status).isEqualTo(AppointmentStatus.IN_PROGRESS);
        assertThat(service.start(doctor, a.id).status).isEqualTo(AppointmentStatus.IN_PROGRESS);
        assertThatThrownBy(() -> service.complete(patient("pat-a"), a.id, "x"))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.status()).isEqualTo(HttpStatus.FORBIDDEN));
        assertThat(service.complete(doctor, a.id, "Rest and fluids").status).isEqualTo(AppointmentStatus.COMPLETED);
        assertThatThrownBy(() -> service.cancel(patient("pat-a"), a.id, null))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.status()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY));
    }

    @Test
    void roomOpensOnlyInsideJoinWindow() {
        Appointment later = service.book(patient("pat-a"), slot("slot-tomorrow"), null);
        assertThatThrownBy(() -> service.start(patient("pat-a"), later.id))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.status()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY));
    }

    @Test
    void otherUsersCannotAccessAppointment() {
        Appointment a = service.book(patient("pat-a"), slot("slot-tomorrow"), null);
        assertThatThrownBy(() -> service.get(patient("pat-intruder"), a.id))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.status()).isEqualTo(HttpStatus.FORBIDDEN));
        AuthUser otherDoctor = new AuthUser("prc-9", "Dr. Nine", "n@test", AuthUser.PRACTITIONER);
        assertThatThrownBy(() -> service.room(otherDoctor, a.id))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.status()).isEqualTo(HttpStatus.FORBIDDEN));
    }
}
