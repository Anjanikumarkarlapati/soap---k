import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  APPOINTMENT_FILTER_OPTIONS,
  DEMO_PATIENT_PROFILES,
  HAPTIC_PATTERNS,
  LAB_REPORTS_LOG,
  NEXT_APPOINTMENT_DECK_DATA,
  PATIENT_CARE_SNAPSHOT,
  PRE_VISIT_CHECKLIST,
  QUICK_ACTIONS,
  REMINDER_LEAD_MS,
  VITALS_MONITORING_LOG,
  buildAppointmentDeck,
  buildPatientCareSnapshot,
  buildReminderNotificationPayload,
  buildRotatingDoctorAppointments,
  computeReminderSchedule,
  evaluateVitalStatus,
  filterPrescriptions,
  filterUpcomingAppointments,
  filterVitals,
  getDemoPatientProfile,
  getRelativeStackOrder,
  stepDeckIndex,
  triggerDeckHaptic,
} from '../healthconnect-platform/frontend/src/patientDashboardData.ts';

describe('Patient Dashboard data & pure filtering helpers', () => {
  it('provides at least five demo details in every dashboard category', () => {
    assert.ok(PATIENT_CARE_SNAPSHOT.length >= 5, 'Expected >= 5 care snapshot details');
    assert.ok(QUICK_ACTIONS.length >= 5, 'Expected >= 5 quick action items');
    assert.ok(APPOINTMENT_FILTER_OPTIONS.length >= 5, 'Expected >= 5 appointment filter categories');
    assert.ok(PRE_VISIT_CHECKLIST.length >= 5, 'Expected >= 5 pre-visit checklist items');
    assert.ok(VITALS_MONITORING_LOG.length >= 5, 'Expected >= 5 vitals monitoring entries');
    assert.ok(LAB_REPORTS_LOG.length >= 5, 'Expected >= 5 lab report entries');
  });

  it('classifies normal, elevated, and abnormal readings across all 5 vital metrics', () => {
    assert.equal(evaluateVitalStatus({ type: 'bp', value: 118, secondaryValue: 76 }).isAbnormal, false);
    assert.equal(evaluateVitalStatus({ type: 'bp', value: 138, secondaryValue: 88 }).label, 'Elevated');
    assert.equal(evaluateVitalStatus({ type: 'bp', value: 152, secondaryValue: 95 }).label, 'High BP');

    assert.equal(evaluateVitalStatus({ type: 'hr', value: 72 }).isAbnormal, false);
    assert.equal(evaluateVitalStatus({ type: 'hr', value: 114 }).label, 'High HR');
    assert.equal(evaluateVitalStatus({ type: 'hr', value: 52 }).label, 'Low HR');

    assert.equal(evaluateVitalStatus({ type: 'glucose', value: 90 }).isAbnormal, false);
    assert.equal(evaluateVitalStatus({ type: 'glucose', value: 110 }).label, 'Elevated');
    assert.equal(evaluateVitalStatus({ type: 'glucose', value: 132 }).label, 'High Glucose');

    assert.equal(evaluateVitalStatus({ type: 'spo2', value: 98 }).isAbnormal, false);
    assert.equal(evaluateVitalStatus({ type: 'spo2', value: 93 }).label, 'Borderline');
    assert.equal(evaluateVitalStatus({ type: 'spo2', value: 89 }).label, 'Low SpO₂');

    assert.equal(evaluateVitalStatus({ type: 'temp', value: 98.4 }).isAbnormal, false);
    assert.equal(evaluateVitalStatus({ type: 'temp', value: 100.8 }).label, 'Fever');

    const abnormalDefaults = filterVitals(VITALS_MONITORING_LOG, 'abnormal');
    const normalDefaults = filterVitals(VITALS_MONITORING_LOG, 'normal');
    assert.equal(abnormalDefaults.length, 3);
    assert.equal(normalDefaults.length, 2);
  });

  it('filters upcoming appointments by category and search query', () => {
    const now = new Date('2026-11-27T10:00:00.000Z').getTime();
    const list = [
      {
        id: '1',
        practitionerName: 'Dr. Meera Iyer',
        specialty: 'General Medicine',
        reason: 'Blood pressure review',
        startTime: new Date(now + 30 * 60_000).toISOString(),
      },
      {
        id: '2',
        practitionerName: 'Dr. James Okafor',
        specialty: 'Dermatology',
        reason: 'Eczema follow-up',
        startTime: new Date(now + 2 * 24 * 60 * 60_000).toISOString(),
      },
      {
        id: '3',
        practitionerName: 'Dr. Sofia Lindqvist',
        specialty: 'Pediatrics',
        reason: 'Immunization schedule',
        startTime: new Date(now + 10 * 24 * 60 * 60_000).toISOString(),
      },
    ];

    assert.equal(filterUpcomingAppointments(list, 'all', '', now).length, 3);
    assert.equal(filterUpcomingAppointments(list, 'today', '', now).length, 1);
    assert.equal(filterUpcomingAppointments(list, 'week', '', now).length, 2);
    assert.equal(filterUpcomingAppointments(list, 'general', '', now).length, 1);
    assert.equal(filterUpcomingAppointments(list, 'specialist', '', now).length, 2);
    assert.equal(filterUpcomingAppointments(list, 'all', 'eczema', now).length, 1);
  });

  it('sorts and filters previous prescriptions by medication, notes, or practitioner', () => {
    const rxList = [
      {
        id: 'rx-old',
        practitionerName: 'Dr. Meera Iyer',
        notes: 'Avoid spicy food',
        finalizedAt: '2026-09-01T10:00:00.000Z',
        items: [{ medicineName: 'Pantoprazole', dosage: '40 mg', instructions: 'Before breakfast' }],
      },
      {
        id: 'rx-new',
        practitionerName: 'Dr. James Okafor',
        notes: 'Apply moisturizer',
        finalizedAt: '2026-11-20T10:00:00.000Z',
        items: [{ medicineName: 'Hydrocortisone 1%', dosage: 'Thin layer', instructions: 'Forearm' }],
      },
    ];

    const sorted = filterPrescriptions(rxList, '');
    assert.equal(sorted[0].id, 'rx-new');
    assert.equal(sorted[1].id, 'rx-old');

    const byMed = filterPrescriptions(rxList, 'pantoprazole');
    assert.equal(byMed.length, 1);
    assert.equal(byMed[0].id, 'rx-old');

    const byDoc = filterPrescriptions(rxList, 'okafor');
    assert.equal(byDoc.length, 1);
    assert.equal(byDoc[0].id, 'rx-new');
  });

  it('always builds a rotating Home Next Appointment roster of at least 5 distinct doctors', () => {
    const emptySlides = buildRotatingDoctorAppointments([]);
    assert.ok(emptySlides.length >= 5, 'Expected at least 5 doctors even with no booked visits');
    assert.equal(new Set(emptySlides.map((s) => s.practitionerId)).size, emptySlides.length);

    const partialBooked = buildRotatingDoctorAppointments([
      {
        id: 'apt-1',
        practitionerId: 'prc-meera',
        practitionerName: 'Dr. Meera Iyer',
        specialty: 'General Medicine',
        startTime: new Date().toISOString(),
        endTime: new Date(Date.now() + 30 * 60_000).toISOString(),
        status: 'CONFIRMED',
        roomId: 'hc-room-1',
        reason: 'Annual review',
      },
    ]);
    assert.equal(partialBooked.length, 5);
    assert.equal(partialBooked[0].isBooked, true);
    assert.equal(partialBooked[0].practitionerId, 'prc-meera');
    assert.equal(new Set(partialBooked.map((s) => s.practitionerId)).size, 5);
  });

  it('provides all 5 exact doctor profiles and circular 3D stack math for NextAppointmentDeck', () => {
    assert.equal(NEXT_APPOINTMENT_DECK_DATA.length, 5);
    assert.deepEqual(
      NEXT_APPOINTMENT_DECK_DATA.map((d) => d.doctorName),
      [
        'Dr. Meera Iyer',
        'Dr. Arvind Menon',
        'Dr. Ananya Sharma',
        'Dr. Rohan Deshmukh',
        'Dr. Priya Nair',
      ],
    );
    assert.equal(NEXT_APPOINTMENT_DECK_DATA[0].roomId, 'hc-room-up-1');
    assert.equal(NEXT_APPOINTMENT_DECK_DATA[0].isOpenNow, true);
    assert.equal(NEXT_APPOINTMENT_DECK_DATA[3].status, 'Upcoming');

    // Relative stack ordering wraps cleanly around the 5-card queue
    assert.equal(getRelativeStackOrder(0, 0, 5), 0);
    assert.equal(getRelativeStackOrder(1, 0, 5), 1);
    assert.equal(getRelativeStackOrder(0, 1, 5), 4);
    assert.equal(stepDeckIndex(4, 1, 5), 0);
    assert.equal(stepDeckIndex(0, -1, 5), 4);

    // Hydrates live join/detail routes from booked upcoming appointments
    const hydrated = buildAppointmentDeck([
      { id: 'apt-live-1', practitionerId: 'prc-meera', practitionerName: 'Dr. Meera Iyer' },
    ]);
    assert.equal(hydrated[0].joinTo, '/consult/apt-live-1');
    assert.equal(hydrated[0].detailsTo, '/appointments/apt-live-1');
  });

  it('schedules Join Reminder browser notifications 5 minutes prior and handles imminent/past windows', () => {
    const startIso = '2026-11-30T10:00:00+05:30';
    const startMs = Date.parse(startIso);

    // 20 minutes before start -> scheduled to fire in exactly 15 minutes (5 min prior)
    const early = computeReminderSchedule(startIso, startMs - 20 * 60_000, REMINDER_LEAD_MS);
    assert.equal(early.status, 'scheduled');
    assert.equal(early.delayMs, 15 * 60_000);
    assert.equal(early.triggerAtMs, startMs - 5 * 60_000);

    // 3 minutes before start -> imminent (fires immediately)
    const imminent = computeReminderSchedule(startIso, startMs - 3 * 60_000, REMINDER_LEAD_MS);
    assert.equal(imminent.status, 'imminent');
    assert.equal(imminent.delayMs, 0);

    // 45 minutes after start -> past
    const past = computeReminderSchedule(startIso, startMs + 45 * 60_000, REMINDER_LEAD_MS);
    assert.equal(past.status, 'past');
    assert.equal(past.delayMs, null);

    const payload = buildReminderNotificationPayload(NEXT_APPOINTMENT_DECK_DATA[1]);
    assert.match(payload.title, /5 minutes/i);
    assert.match(payload.body, /Cardiology/);
    assert.match(payload.body, /hc-room-card-4/);
  });

  it('triggers subtle haptic vibration sequences only on mobile/touch devices when reduced motion is off', () => {
    const calls: Array<number | number[]> = [];
    const mockNav = {
      maxTouchPoints: 5,
      vibrate: (pattern: number | number[]) => {
        calls.push(pattern);
        return true;
      },
    };

    // Mobile touch device triggers the subtle switchNext sequence
    assert.equal(triggerDeckHaptic('switchNext', { navigator: mockNav, isTouchDevice: true, reducedMotion: false }), true);
    assert.deepEqual(calls[0], [...HAPTIC_PATTERNS.switchNext]);

    // Desktop non-touch device does not vibrate
    assert.equal(triggerDeckHaptic('switchNext', { navigator: mockNav, isTouchDevice: false, reducedMotion: false }), false);
    assert.equal(calls.length, 1);

    // Reduced motion preference suppresses haptics even on mobile
    assert.equal(triggerDeckHaptic('toggleOn', { navigator: mockNav, isTouchDevice: true, reducedMotion: true }), false);
    assert.equal(calls.length, 1);
  });

  it('provides complete demo patient details and personalizes the care snapshot per signed-in patient', () => {
    assert.equal(DEMO_PATIENT_PROFILES.length, 5);
    for (const p of DEMO_PATIENT_PROFILES) {
      assert.match(p.memberId, /^HC-IN-\d{5}$/);
      assert.ok(p.phone.startsWith('+91 '));
      assert.ok(p.bloodGroup.length >= 2);
      assert.ok(p.allergies.length > 0);
      assert.ok(p.emergencyContact.includes('+91'));
      assert.ok(p.preferredPharmacy.length > 0);
    }

    const priya = getDemoPatientProfile('priya.shah@healthconnect.dev');
    assert.equal(priya.memberId, 'HC-IN-41209');
    assert.equal(priya.city, 'Mumbai');

    const priyaSnap = buildPatientCareSnapshot({ id: 'pat-priya', email: 'priya.shah@healthconnect.dev' });
    assert.ok(priyaSnap.length >= 5);
    assert.equal(priyaSnap[0].value, 'HC-IN-41209');
    assert.ok(priyaSnap.some((s) => s.label === 'Allergies' && /Beta-blockers/i.test(s.value)));
  });
});
