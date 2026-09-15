package com.healthconnect.prescription;

import com.healthconnect.common.ApiException;
import com.healthconnect.common.AuthUser;
import com.healthconnect.prescription.PrescriptionServiceApplication.PrescriptionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

@SpringBootTest(properties = {"eureka.client.enabled=false", "spring.cloud.discovery.enabled=false"})
class PrescriptionServiceTest {

    @Autowired
    PrescriptionService service;
    @Autowired
    PrescriptionRepository repo;
    @MockitoBean
    AppointmentClient appointments;

    final AuthUser doctor = new AuthUser("prc-1", "Dr. Test", "d@test", AuthUser.PRACTITIONER);
    final AuthUser patient = new AuthUser("pat-1", "Pat", "p@test", AuthUser.PATIENT);

    @BeforeEach
    void setUp() {
        repo.deleteAll();
        when(appointments.get("appt-done")).thenReturn(new AppointmentClient.AppointmentRef("appt-done", "pat-1", "Pat", "prc-1", "Dr. Test", "COMPLETED"));
        when(appointments.get("appt-future")).thenReturn(new AppointmentClient.AppointmentRef("appt-future", "pat-1", "Pat", "prc-1", "Dr. Test", "CONFIRMED"));
        when(appointments.get("appt-other")).thenReturn(new AppointmentClient.AppointmentRef("appt-other", "pat-1", "Pat", "prc-2", "Dr. Other", "COMPLETED"));
    }

    static Prescription.Item item(String name) {
        Prescription.Item i = new Prescription.Item();
        i.medicineName = name;
        i.dosage = "500 mg";
        i.frequency = "Twice daily";
        i.duration = "5 days";
        return i;
    }

    static void expect(Runnable r, HttpStatus status) {
        assertThatThrownBy(r::run).isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.status()).isEqualTo(status));
    }

    @Test
    void draftReviewFinalizeLifecycle() {
        Prescription p = service.create(doctor, new PrescriptionService.CreateRequest("appt-done", "Hydrate", List.of(item("Amoxicillin"))));
        assertThat(p.status).isEqualTo(Prescription.Status.DRAFT);

        // patient cannot see a draft, and it must look like nothing was issued
        expect(() -> service.view(patient, p.id), HttpStatus.NOT_FOUND);
        assertThat(service.mine(patient)).isEmpty();

        service.update(doctor, p.id, new PrescriptionService.UpdateRequest("Hydrate well", List.of(item("Amoxicillin"), item("Paracetamol"))));
        Prescription finalized = service.finalizePrescription(doctor, p.id);
        assertThat(finalized.status).isEqualTo(Prescription.Status.FINALIZED);
        assertThat(finalized.finalizedAt).isNotNull();

        expect(() -> service.update(doctor, p.id, new PrescriptionService.UpdateRequest("x", List.of(item("X")))), HttpStatus.UNPROCESSABLE_ENTITY);
        expect(() -> service.finalizePrescription(doctor, p.id), HttpStatus.UNPROCESSABLE_ENTITY);

        assertThat(service.view(patient, p.id).items).hasSize(2);
        assertThat(service.mine(patient)).hasSize(1);
    }

    @Test
    void onlyTheConsultingPractitionerCanPrescribeForEligibleConsultations() {
        expect(() -> service.create(doctor, new PrescriptionService.CreateRequest("appt-other", null, List.of(item("A")))), HttpStatus.FORBIDDEN);
        expect(() -> service.create(doctor, new PrescriptionService.CreateRequest("appt-future", null, List.of(item("A")))), HttpStatus.UNPROCESSABLE_ENTITY);

        service.create(doctor, new PrescriptionService.CreateRequest("appt-done", null, List.of(item("A"))));
        expect(() -> service.create(doctor, new PrescriptionService.CreateRequest("appt-done", null, List.of(item("B")))), HttpStatus.CONFLICT);
    }

    @Test
    void otherPractitionersCannotEditOrView() {
        Prescription p = service.create(doctor, new PrescriptionService.CreateRequest("appt-done", null, List.of(item("A"))));
        AuthUser other = new AuthUser("prc-2", "Dr. Other", "o@test", AuthUser.PRACTITIONER);
        expect(() -> service.view(other, p.id), HttpStatus.FORBIDDEN);
        expect(() -> service.finalizePrescription(other, p.id), HttpStatus.FORBIDDEN);
    }
}
