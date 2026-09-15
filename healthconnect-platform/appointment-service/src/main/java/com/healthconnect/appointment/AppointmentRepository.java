package com.healthconnect.appointment;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface AppointmentRepository extends JpaRepository<Appointment, String> {

    Optional<Appointment> findByPatientIdAndIdempotencyKey(String patientId, String idempotencyKey);

    List<Appointment> findByPatientIdOrderByStartTimeDesc(String patientId);

    List<Appointment> findByPractitionerIdOrderByStartTimeDesc(String practitionerId);

    List<Appointment> findAllByOrderByStartTimeDesc();

    @Query("select a.slotId from Appointment a where a.practitionerId = :practitionerId and a.slotKey is not null")
    List<String> bookedSlotIds(String practitionerId);

    @Query("""
            select count(a) > 0 from Appointment a
            where a.patientId = :patientId and a.slotKey is not null and a.id <> :excludeId
              and a.startTime < :end and a.endTime > :start""")
    boolean patientHasOverlap(String patientId, Instant start, Instant end, String excludeId);
}
