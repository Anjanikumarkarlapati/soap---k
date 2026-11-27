/**
 * Structured demo datasets (5+ details per dashboard category) and pure
 * filtering/summary helpers for the Patient Dashboard view.
 */

export interface SnapshotItem {
  label: string;
  value: string;
  mono?: boolean;
}

export interface QuickActionItem {
  to: string;
  title: string;
  description: string;
}

export interface PrepChecklistItem {
  id: string;
  title: string;
  detail: string;
  defaultDone: boolean;
}

export type VitalType = 'bp' | 'hr' | 'glucose' | 'spo2' | 'temp';
export type VitalSeverity = 'normal' | 'elevated' | 'abnormal';

export interface VitalEntry {
  id: string;
  type: VitalType;
  metric: string;
  reading: string;
  unit: string;
  value: number;
  secondaryValue?: number; // diastolic for blood pressure
  reference: string;
  recorded: string;
  status: string;
}

export interface VitalEvaluation {
  severity: VitalSeverity;
  isAbnormal: boolean;
  label: string;
  guidance: string;
}

export function evaluateVitalStatus(vital: Pick<VitalEntry, 'type' | 'value' | 'secondaryValue'>): VitalEvaluation {
  switch (vital.type) {
    case 'bp': {
      const sys = vital.value;
      const dia = vital.secondaryValue ?? 80;
      if (sys >= 140 || dia >= 90) {
        return {
          severity: 'abnormal',
          isAbnormal: true,
          label: 'High BP',
          guidance: 'Above hypertension threshold — discuss with your doctor at your upcoming visit.',
        };
      }
      if (sys >= 130 || dia >= 85) {
        return {
          severity: 'elevated',
          isAbnormal: true,
          label: 'Elevated',
          guidance: 'Slightly above target (< 120/80 mmHg) — recheck after 5 minutes of seated rest.',
        };
      }
      if (sys < 90 || dia < 60) {
        return {
          severity: 'abnormal',
          isAbnormal: true,
          label: 'Low BP',
          guidance: 'Below normal resting range — hydrate and note any lightheadedness.',
        };
      }
      return { severity: 'normal', isAbnormal: false, label: 'Normal', guidance: '' };
    }
    case 'hr': {
      if (vital.value > 100) {
        return {
          severity: 'abnormal',
          isAbnormal: true,
          label: 'High HR',
          guidance: 'Resting pulse above 100 bpm — recheck at rest and review with your physician.',
        };
      }
      if (vital.value < 60) {
        return {
          severity: 'elevated',
          isAbnormal: true,
          label: 'Low HR',
          guidance: 'Resting pulse below 60 bpm — monitor for fatigue or dizziness.',
        };
      }
      return { severity: 'normal', isAbnormal: false, label: 'Normal', guidance: '' };
    }
    case 'glucose': {
      if (vital.value >= 126) {
        return {
          severity: 'abnormal',
          isAbnormal: true,
          label: 'High Glucose',
          guidance: 'Fasting reading above 125 mg/dL — flag for your General Medicine review.',
        };
      }
      if (vital.value >= 100) {
        return {
          severity: 'elevated',
          isAbnormal: true,
          label: 'Elevated',
          guidance: 'Above fasting target (70–99 mg/dL) — track fasting levels over 3 mornings.',
        };
      }
      if (vital.value < 70) {
        return {
          severity: 'abnormal',
          isAbnormal: true,
          label: 'Low Glucose',
          guidance: 'Below 70 mg/dL — take fast-acting carbohydrates and retest in 15 minutes.',
        };
      }
      return { severity: 'normal', isAbnormal: false, label: 'Normal', guidance: '' };
    }
    case 'spo2': {
      if (vital.value < 92) {
        return {
          severity: 'abnormal',
          isAbnormal: true,
          label: 'Low SpO₂',
          guidance: 'Oxygen saturation below 92% — seek prompt clinical evaluation.',
        };
      }
      if (vital.value < 95) {
        return {
          severity: 'elevated',
          isAbnormal: true,
          label: 'Borderline',
          guidance: 'Slightly below 95% target — sit upright and remeasure after deep breaths.',
        };
      }
      return { severity: 'normal', isAbnormal: false, label: 'Normal', guidance: '' };
    }
    case 'temp': {
      if (vital.value >= 100.4) {
        return {
          severity: 'abnormal',
          isAbnormal: true,
          label: 'Fever',
          guidance: 'At or above 100.4 °F — hydrate and monitor temperature every 4 hours.',
        };
      }
      if (vital.value > 99.1) {
        return {
          severity: 'elevated',
          isAbnormal: true,
          label: 'Low-grade',
          guidance: 'Mildly elevated above 99.0 °F — recheck in a few hours.',
        };
      }
      if (vital.value < 96.8) {
        return {
          severity: 'abnormal',
          isAbnormal: true,
          label: 'Low Temp',
          guidance: 'Below 96.8 °F — verify thermometer reading and stay warm.',
        };
      }
      return { severity: 'normal', isAbnormal: false, label: 'Normal', guidance: '' };
    }
  }
}

export function filterVitals(
  vitals: VitalEntry[],
  mode: 'all' | 'abnormal' | 'normal' = 'all',
): VitalEntry[] {
  if (mode === 'all') return vitals;
  return vitals.filter((v) => {
    const { isAbnormal } = evaluateVitalStatus(v);
    return mode === 'abnormal' ? isAbnormal : !isAbnormal;
  });
}

export interface LabReportEntry {
  id: string;
  title: string;
  lab: string;
  date: string;
  summary: string;
  status: string;
}

export interface FilterableAppointment {
  id: string;
  practitionerName?: string;
  specialty?: string;
  reason?: string | null;
  startTime: string;
}

export interface FilterablePrescription {
  id: string;
  practitionerName?: string;
  notes?: string | null;
  finalizedAt?: string | null;
  updatedAt?: string;
  items?: Array<{
    medicineName: string;
    dosage: string;
    instructions?: string | null;
  }>;
}

export interface DemoPatientProfile {
  id: string;
  name: string;
  email: string;
  memberId: string;
  age: number;
  sex: 'Male' | 'Female';
  bloodGroup: string;
  city: string;
  phone: string;
  dateOfBirth: string;
  carePlan: string;
  primaryDoctor: string;
  preferredPharmacy: string;
  allergies: string;
  chronicConditions: string;
  emergencyContact: string;
  clinicalSummary: string;
}

export const DEMO_PATIENT_PROFILES: DemoPatientProfile[] = [
  {
    id: 'pat-alex',
    name: 'Alex Morgan',
    email: 'alex.morgan@healthconnect.dev',
    memberId: 'HC-IN-40821',
    age: 35,
    sex: 'Male',
    bloodGroup: 'O+',
    city: 'Bengaluru',
    phone: '+91 98450 21408',
    dateOfBirth: '1991-04-12',
    carePlan: 'HealthConnect Plus India',
    primaryDoctor: 'Dr. Meera Iyer · General Medicine',
    preferredPharmacy: 'Indiranagar 24×7 MedDesk, Bengaluru',
    allergies: 'Aspirin (mild gastric), Pollen',
    chronicConditions: 'Seasonal Allergic Rhinitis · Vitamin D Insufficiency',
    emergencyContact: 'Rohan Morgan (Brother) · +91 98450 21999',
    clinicalSummary: 'Rhinitis · Vit D · Sinus/Chest X-Ray',
  },
  {
    id: 'pat-priya',
    name: 'Priya Shah',
    email: 'priya.shah@healthconnect.dev',
    memberId: 'HC-IN-41209',
    age: 40,
    sex: 'Female',
    bloodGroup: 'B+',
    city: 'Mumbai',
    phone: '+91 98201 77432',
    dateOfBirth: '1986-09-03',
    carePlan: 'HealthConnect Respiratory Care',
    primaryDoctor: 'Dr. Ananya Menon · Pulmonology',
    preferredPharmacy: 'Apollo 24×7 Bandra West, Mumbai',
    allergies: 'Beta-blockers (severe bronchospasm)',
    chronicConditions: 'Moderate Persistent Asthma · Dust Sensitivity',
    emergencyContact: 'Nikhil Shah (Spouse) · +91 98201 88914',
    clinicalSummary: 'Asthma Emergency · Chest X-Ray · Beta-blocker allergy',
  },
  {
    id: 'pat-arjun',
    name: 'Arjun Deshmukh',
    email: 'arjun.deshmukh@healthconnect.dev',
    memberId: 'HC-IN-39844',
    age: 54,
    sex: 'Male',
    bloodGroup: 'A+',
    city: 'Pune',
    phone: '+91 98220 44109',
    dateOfBirth: '1972-02-19',
    carePlan: 'HealthConnect Chronic Care India',
    primaryDoctor: 'Dr. Arvind Menon · Cardiology',
    preferredPharmacy: 'MedPlus Koregaon Park, Pune',
    allergies: 'Penicillin / Amoxicillin (anaphylaxis)',
    chronicConditions: 'Type 2 Diabetes · Stage 1 Hypertension',
    emergencyContact: 'Sunita Deshmukh (Spouse) · +91 98220 44981',
    clinicalSummary: 'T2DM & Hypertension · Penicillin allergy',
  },
  {
    id: 'pat-kavya',
    name: 'Kavya Nair',
    email: 'kavya.nair@healthconnect.dev',
    memberId: 'HC-IN-43017',
    age: 31,
    sex: 'Female',
    bloodGroup: 'AB+',
    city: 'Kochi',
    phone: '+91 98470 55100',
    dateOfBirth: '1995-07-24',
    carePlan: 'HealthConnect Essential India',
    primaryDoctor: 'Dr. Rohan Deshmukh · Orthopedics',
    preferredPharmacy: 'Aster MedDesk Panampilly, Kochi',
    allergies: 'Strict NSAID allergy (Ibuprofen, Diclofenac)',
    chronicConditions: 'Distal Radius Fracture Recovery',
    emergencyContact: 'Deepak Nair (Father) · +91 98470 55890',
    clinicalSummary: 'Wrist Fracture X-Ray · Strict NSAID allergy',
  },
  {
    id: 'pat-vikram',
    name: 'Vikram Rao',
    email: 'vikram.rao@healthconnect.dev',
    memberId: 'HC-IN-40562',
    age: 48,
    sex: 'Male',
    bloodGroup: 'O-',
    city: 'Hyderabad',
    phone: '+91 99001 66230',
    dateOfBirth: '1978-11-08',
    carePlan: 'HealthConnect Plus India',
    primaryDoctor: 'Dr. Ananya Menon · Pulmonology',
    preferredPharmacy: 'Wellness Forever Jubilee Hills, Hyderabad',
    allergies: 'Sulfonamides / Sulfa drugs (severe rash)',
    chronicConditions: 'Post-Pneumonia Pulmonary Recovery',
    emergencyContact: 'Meenakshi Rao (Spouse) · +91 99001 66845',
    clinicalSummary: 'Pneumonia Serial X-Rays · Sulfa allergy',
  },
];

export function getDemoPatientProfile(idOrEmail?: string | null): DemoPatientProfile {
  const needle = String(idOrEmail || '').trim().toLowerCase();
  if (needle) {
    const matched = DEMO_PATIENT_PROFILES.find(
      (p) => p.id.toLowerCase() === needle || p.email.toLowerCase() === needle,
    );
    if (matched) return matched;
  }
  return DEMO_PATIENT_PROFILES[0];
}

export function buildPatientCareSnapshot(
  user?: { id?: string; email?: string; name?: string } | null,
): SnapshotItem[] {
  const profile = getDemoPatientProfile(user?.id || user?.email);
  return [
    { label: 'Member ID', value: profile.memberId, mono: true },
    { label: 'Demographics', value: `${profile.age} yrs · ${profile.sex} · ${profile.bloodGroup} · ${profile.city}` },
    { label: 'Care plan', value: profile.carePlan },
    { label: 'Primary doctor', value: profile.primaryDoctor },
    { label: 'Allergies', value: profile.allergies },
    { label: 'Preferred pharmacy', value: profile.preferredPharmacy },
  ];
}

export const PATIENT_CARE_SNAPSHOT: SnapshotItem[] = buildPatientCareSnapshot(DEMO_PATIENT_PROFILES[0]);

export const QUICK_ACTIONS: QuickActionItem[] = [
  {
    to: '/find',
    title: 'Find Practitioner',
    description: 'Search verified specialists by language and live availability.',
  },
  {
    to: '/find',
    title: 'Book Consultation',
    description: 'Reserve a 30-minute private video slot in IST.',
  },
  {
    to: '/appointments',
    title: 'My Appointments',
    description: 'Manage upcoming, completed, and rescheduled visits.',
  },
  {
    to: '/prescriptions',
    title: 'Prescriptions',
    description: 'Download finalized digital prescriptions and dosage plans.',
  },
  {
    to: '/profile',
    title: 'Health Profile',
    description: 'Keep contact numbers, date of birth, and privacy details current.',
  },
];

export const PRE_VISIT_CHECKLIST: PrepChecklistItem[] = [
  {
    id: 'prep-camera',
    title: 'Test camera and microphone',
    detail: 'Confirm browser permissions 10 minutes before your video session opens.',
    defaultDone: true,
  },
  {
    id: 'prep-vitals',
    title: 'Log latest home blood pressure & temperature',
    detail: 'Share recent morning readings so your practitioner can track trends.',
    defaultDone: true,
  },
  {
    id: 'prep-meds',
    title: 'Review active medications and supplements',
    detail: 'Note current dosages including any over-the-counter remedies.',
    defaultDone: false,
  },
  {
    id: 'prep-labs',
    title: 'Keep recent diagnostic reports handy',
    detail: 'Have your latest CBC, lipid, or Vitamin D summary ready for discussion.',
    defaultDone: false,
  },
  {
    id: 'prep-room',
    title: 'Choose a quiet, well-lit space',
    detail: 'Use a stable connection for uninterrupted encrypted clinical video.',
    defaultDone: false,
  },
];

export const VITALS_MONITORING_LOG: VitalEntry[] = [
  {
    id: 'vital-bp',
    type: 'bp',
    metric: 'Blood Pressure',
    reading: '138 / 88 mmHg',
    unit: 'mmHg',
    value: 138,
    secondaryValue: 88,
    reference: 'Target < 120/80 mmHg',
    recorded: 'Today · 7:45 AM',
    status: 'Elevated',
  },
  {
    id: 'vital-hr',
    type: 'hr',
    metric: 'Heart Rate',
    reading: '72 bpm',
    unit: 'bpm',
    value: 72,
    reference: 'Range 60–100 bpm',
    recorded: 'Today · 7:45 AM',
    status: 'Normal',
  },
  {
    id: 'vital-glucose',
    type: 'glucose',
    metric: 'Glucose (Fasting)',
    reading: '132 mg/dL',
    unit: 'mg/dL',
    value: 132,
    reference: 'Range 70–99 mg/dL',
    recorded: 'Today · 7:20 AM',
    status: 'High Glucose',
  },
  {
    id: 'vital-spo2',
    type: 'spo2',
    metric: 'SpO₂ (Blood Oxygen)',
    reading: '98 %',
    unit: '%',
    value: 98,
    reference: 'Target 95–100%',
    recorded: 'Yesterday · 9:10 PM',
    status: 'Normal',
  },
  {
    id: 'vital-temp',
    type: 'temp',
    metric: 'Temperature',
    reading: '100.8 °F',
    unit: '°F',
    value: 100.8,
    reference: 'Range 97.0–99.0 °F',
    recorded: 'Today · 8:15 AM',
    status: 'Fever',
  },
];

export const LAB_REPORTS_LOG: LabReportEntry[] = [
  {
    id: 'lab-cbc',
    title: 'Complete Blood Count (CBC)',
    lab: 'HealthConnect Diagnostics · MG Road',
    date: '14 Nov 2026',
    summary: 'Hemoglobin 14.2 g/dL · WBC 6.4 ×10³/µL',
    status: 'Within range',
  },
  {
    id: 'lab-lipid',
    title: 'Fasting Lipid Profile',
    lab: 'HealthConnect Diagnostics · MG Road',
    date: '14 Nov 2026',
    summary: 'Total 176 mg/dL · LDL 98 mg/dL · HDL 56 mg/dL',
    status: 'Within range',
  },
  {
    id: 'lab-vitd',
    title: 'Vitamin D (25-Hydroxy)',
    lab: 'HealthConnect Diagnostics · Indiranagar',
    date: '01 Nov 2026',
    summary: '21.4 ng/mL · Supplementation underway',
    status: 'Follow-up scheduled',
  },
  {
    id: 'lab-hba1c',
    title: 'HbA1c (Glycated Hemoglobin)',
    lab: 'HealthConnect Diagnostics · MG Road',
    date: '18 Oct 2026',
    summary: '5.3 % · Non-diabetic baseline',
    status: 'Within range',
  },
  {
    id: 'lab-tsh',
    title: 'Thyroid Stimulating Hormone (TSH)',
    lab: 'HealthConnect Diagnostics · Koramangala',
    date: '04 Oct 2026',
    summary: '2.18 µIU/mL · Euthyroid status',
    status: 'Within range',
  },
];

export const APPOINTMENT_FILTER_OPTIONS: Array<[string, string]> = [
  ['all', 'All upcoming'],
  ['today', 'Today'],
  ['week', 'Next 7 days'],
  ['general', 'General Medicine'],
  ['specialist', 'Specialists'],
];

/**
 * Pure filter function for upcoming appointments on the Patient Dashboard.
 */
export function filterUpcomingAppointments<T extends FilterableAppointment>(
  appointments: T[],
  filterKey = 'all',
  query = '',
  nowMs = Date.now(),
): T[] {
  const needle = String(query || '').trim().toLowerCase();
  const nowDateStr = new Date(nowMs).toDateString();
  const weekCutoff = nowMs + 7 * 24 * 60 * 60_000;

  return (appointments || []).filter((appt) => {
    const startMs = new Date(appt.startTime).getTime();
    if (filterKey === 'today' && new Date(appt.startTime).toDateString() !== nowDateStr) return false;
    if (filterKey === 'week' && (startMs < nowMs - 30 * 60_000 || startMs > weekCutoff)) return false;
    if (filterKey === 'general' && appt.specialty !== 'General Medicine') return false;
    if (filterKey === 'specialist' && appt.specialty === 'General Medicine') return false;

    if (!needle) return true;
    const haystack = `${appt.practitionerName || ''} ${appt.specialty || ''} ${appt.reason || ''}`.toLowerCase();
    return haystack.includes(needle);
  });
}

/**
 * Pure filter function for previous finalized prescriptions on the Patient Dashboard.
 */
export function filterPrescriptions<T extends FilterablePrescription>(
  prescriptions: T[],
  query = '',
): T[] {
  const needle = String(query || '').trim().toLowerCase();
  const sorted = [...(prescriptions || [])].sort(
    (a, b) =>
      new Date(b.finalizedAt || b.updatedAt || 0).getTime() -
      new Date(a.finalizedAt || a.updatedAt || 0).getTime(),
  );
  if (!needle) return sorted;
  return sorted.filter((rx) => {
    const medText = (rx.items || []).map((i) => `${i.medicineName} ${i.dosage} ${i.instructions || ''}`).join(' ');
    const haystack = `${rx.practitionerName || ''} ${rx.notes || ''} ${medText}`.toLowerCase();
    return haystack.includes(needle);
  });
}

export interface RotatingDoctorAppointment {
  id: string;
  practitionerId: string;
  practitionerName: string;
  specialty: string;
  startTime: string;
  endTime: string;
  status: string;
  rescheduled?: boolean;
  roomId: string;
  reason: string;
  isBooked: boolean;
}

const FALLBACK_DOCTOR_ROSTER: Array<{
  practitionerId: string;
  practitionerName: string;
  specialty: string;
  reason: string;
  roomId: string;
  offsetHours: number;
}> = [
  {
    practitionerId: 'prc-meera',
    practitionerName: 'Dr. Meera Iyer',
    specialty: 'General Medicine',
    reason: 'Preventive wellness & blood pressure review',
    roomId: 'hc-room-gm01',
    offsetHours: 1,
  },
  {
    practitionerId: 'prc-james',
    practitionerName: 'Dr. James Okafor',
    specialty: 'Dermatology',
    reason: 'Skin barrier & seasonal dermatitis evaluation',
    roomId: 'hc-room-dm02',
    offsetHours: 24,
  },
  {
    practitionerId: 'prc-rohan',
    practitionerName: 'Dr. Rohan Kulkarni',
    specialty: 'Cardiology',
    reason: 'Cardiometabolic, ECG & lipid review',
    roomId: 'hc-room-cd03',
    offsetHours: 48,
  },
  {
    practitionerId: 'prc-sofia',
    practitionerName: 'Dr. Sofia Lindqvist',
    specialty: 'Pediatrics',
    reason: 'Family preventive & immunization consult',
    roomId: 'hc-room-pd04',
    offsetHours: 72,
  },
  {
    practitionerId: 'prc-ananya',
    practitionerName: 'Dr. Ananya Menon',
    specialty: 'Pulmonology',
    reason: 'Chest X-ray & respiratory airway review',
    roomId: 'hc-room-pl05',
    offsetHours: 96,
  },
];

/**
 * Ensures the Home "Next appointment" showcase rotates across a minimum of 5 distinct doctors,
 * prioritizing real upcoming booked appointments first and filling any remaining slots
 * from the verified clinic specialist roster.
 */
export function buildRotatingDoctorAppointments(
  upcomingAppointments: Array<{
    id: string;
    practitionerId: string;
    practitionerName: string;
    specialty: string;
    startTime: string;
    endTime: string;
    status: string;
    rescheduled?: boolean;
    roomId: string;
    reason?: string | null;
  }>,
  nowMs = Date.now(),
): RotatingDoctorAppointment[] {
  const result: RotatingDoctorAppointment[] = [];
  const seenDoctors = new Set<string>();

  for (const appt of upcomingAppointments || []) {
    const key = appt.practitionerId || appt.practitionerName;
    if (seenDoctors.has(key)) continue;
    seenDoctors.add(key);
    result.push({
      id: appt.id,
      practitionerId: appt.practitionerId,
      practitionerName: appt.practitionerName,
      specialty: appt.specialty,
      startTime: appt.startTime,
      endTime: appt.endTime,
      status: appt.status,
      rescheduled: appt.rescheduled,
      roomId: appt.roomId,
      reason: appt.reason || 'General clinical consultation',
      isBooked: true,
    });
  }

  for (const fallback of FALLBACK_DOCTOR_ROSTER) {
    if (result.length >= 5) break;
    if (seenDoctors.has(fallback.practitionerId)) continue;
    seenDoctors.add(fallback.practitionerId);
    const startMs = nowMs + fallback.offsetHours * 60 * 60_000;
    result.push({
      id: `showcase-${fallback.practitionerId}`,
      practitionerId: fallback.practitionerId,
      practitionerName: fallback.practitionerName,
      specialty: fallback.specialty,
      startTime: new Date(startMs).toISOString(),
      endTime: new Date(startMs + 30 * 60_000).toISOString(),
      status: 'CONFIRMED',
      rescheduled: false,
      roomId: fallback.roomId,
      reason: fallback.reason,
      isBooked: false,
    });
  }

  return result;
}

export type DeckAppointmentStatus = 'Confirmed' | 'Upcoming';

export interface NextAppointmentDeckItem {
  id: string;
  practitionerId: string;
  doctorName: string;
  shortName: string;
  specialty: string;
  consultationType: string;
  status: DeckAppointmentStatus;
  startTimeIso: string;
  dateLabel: string;
  timeRange: string;
  timeZoneLabel: string;
  reason: string;
  roomId: string;
  roomAccess: string;
  isOpenNow: boolean;
  avatarUrl: string;
  initials: string;
  joinTo: string;
  detailsTo: string;
}

export const NEXT_APPOINTMENT_DECK_DATA: NextAppointmentDeckItem[] = [
  {
    id: 'deck-meera-iyer',
    practitionerId: 'prc-meera',
    doctorName: 'Dr. Meera Iyer',
    shortName: 'Meera',
    specialty: 'General Medicine',
    consultationType: 'Video consultation',
    status: 'Confirmed',
    startTimeIso: '2026-11-28T00:02:00+05:30',
    dateLabel: 'Saturday, November 28, 2026',
    timeRange: '12:02 AM – 12:32 AM',
    timeZoneLabel: 'Asia/Calcutta',
    reason: 'Quarterly preventive wellness & blood pressure review',
    roomId: 'hc-room-up-1',
    roomAccess: 'Open now · encrypted video ready',
    isOpenNow: true,
    avatarUrl: '/src/assets/images/doctor_meera_iyer_1795803742552.jpg',
    initials: 'MI',
    joinTo: '/appointments',
    detailsTo: '/appointments',
  },
  {
    id: 'deck-arvind-menon',
    practitionerId: 'prc-arvind',
    doctorName: 'Dr. Arvind Menon',
    shortName: 'Arvind',
    specialty: 'Cardiology',
    consultationType: 'Video consultation',
    status: 'Confirmed',
    startTimeIso: '2026-11-30T10:00:00+05:30',
    dateLabel: 'Monday, November 30, 2026',
    timeRange: '10:00 AM – 10:30 AM',
    timeZoneLabel: 'Asia/Calcutta',
    reason: 'Lipid profile & ECG follow-up consultation',
    roomId: 'hc-room-card-4',
    roomAccess: 'Opens 10 mins prior · encrypted video ready',
    isOpenNow: false,
    avatarUrl: '/src/assets/images/doctor_arvind_menon_1795806486334.jpg',
    initials: 'AM',
    joinTo: '/appointments',
    detailsTo: '/appointments',
  },
  {
    id: 'deck-ananya-sharma',
    practitionerId: 'prc-ananya-sharma',
    doctorName: 'Dr. Ananya Sharma',
    shortName: 'Ananya',
    specialty: 'Dermatology',
    consultationType: 'Video consultation',
    status: 'Confirmed',
    startTimeIso: '2026-12-02T16:15:00+05:30',
    dateLabel: 'Wednesday, December 2, 2026',
    timeRange: '04:15 PM – 04:45 PM',
    timeZoneLabel: 'Asia/Calcutta',
    reason: 'Routine skin barrier & active regimen assessment',
    roomId: 'hc-room-derm-2',
    roomAccess: 'Scheduled · encrypted link assigned',
    isOpenNow: false,
    avatarUrl: '/src/assets/images/doctor_ananya_sharma_1795806486784.jpg',
    initials: 'AS',
    joinTo: '/appointments',
    detailsTo: '/appointments',
  },
  {
    id: 'deck-rohan-deshmukh',
    practitionerId: 'prc-rohan-deshmukh',
    doctorName: 'Dr. Rohan Deshmukh',
    shortName: 'Rohan',
    specialty: 'Orthopedics',
    consultationType: 'Video consultation',
    status: 'Upcoming',
    startTimeIso: '2026-12-04T18:00:00+05:30',
    dateLabel: 'Friday, December 4, 2026',
    timeRange: '06:00 PM – 06:30 PM',
    timeZoneLabel: 'Asia/Calcutta',
    reason: 'Posture ergonomics & joint mobility check-in',
    roomId: 'hc-room-ortho-9',
    roomAccess: 'Scheduled · waiting room enabled',
    isOpenNow: false,
    avatarUrl: '/src/assets/images/doctor_rohan_deshmukh_1795806487893.jpg',
    initials: 'RD',
    joinTo: '/appointments',
    detailsTo: '/appointments',
  },
  {
    id: 'deck-priya-nair',
    practitionerId: 'prc-priya-nair',
    doctorName: 'Dr. Priya Nair',
    shortName: 'Priya',
    specialty: 'Clinical Nutrition',
    consultationType: 'Video consultation',
    status: 'Confirmed',
    startTimeIso: '2026-12-06T11:00:00+05:30',
    dateLabel: 'Sunday, December 6, 2026',
    timeRange: '11:00 AM – 11:30 AM',
    timeZoneLabel: 'Asia/Calcutta',
    reason: 'Metabolic panel review & quarterly dietary plan',
    roomId: 'hc-room-nutri-7',
    roomAccess: 'Scheduled · encrypted video ready',
    isOpenNow: false,
    avatarUrl: '/src/assets/images/doctor_priya_nair_1795806488676.jpg',
    initials: 'PN',
    joinTo: '/appointments',
    detailsTo: '/appointments',
  },
];

export const REMINDER_LEAD_MS = 5 * 60 * 1000;
const MAX_TIMEOUT_MS = 2_147_483_647;
const SESSION_GRACE_MS = 30 * 60 * 1000;

export interface ReminderSchedule {
  status: 'scheduled' | 'imminent' | 'past';
  triggerAtMs: number;
  delayMs: number | null;
  remainingMs: number;
}

/**
 * Computes when a 5-minute pre-appointment Join Reminder notification should fire.
 */
export function computeReminderSchedule(
  startTimeIso: string,
  nowMs = Date.now(),
  leadMs = REMINDER_LEAD_MS,
): ReminderSchedule {
  const startMs = Date.parse(startTimeIso);
  if (!Number.isFinite(startMs)) {
    return { status: 'past', triggerAtMs: 0, delayMs: null, remainingMs: 0 };
  }
  const triggerAtMs = startMs - leadMs;
  if (triggerAtMs > nowMs) {
    const remainingMs = triggerAtMs - nowMs;
    return {
      status: 'scheduled',
      triggerAtMs,
      delayMs: Math.min(remainingMs, MAX_TIMEOUT_MS),
      remainingMs,
    };
  }
  if (startMs + SESSION_GRACE_MS > nowMs) {
    return { status: 'imminent', triggerAtMs, delayMs: 0, remainingMs: 0 };
  }
  return { status: 'past', triggerAtMs, delayMs: null, remainingMs: 0 };
}

export interface ReminderNotificationPayload {
  title: string;
  body: string;
  tag: string;
}

export function buildReminderNotificationPayload(
  card: Pick<NextAppointmentDeckItem, 'id' | 'doctorName' | 'specialty' | 'roomId' | 'timeRange' | 'isOpenNow'>,
): ReminderNotificationPayload {
  return {
    title: card.isOpenNow
      ? `Join now: ${card.doctorName}`
      : `Consultation in 5 minutes: ${card.doctorName}`,
    body: `${card.specialty} · ${card.timeRange} · Room ${card.roomId}`,
    tag: `hc-join-reminder-${card.id}`,
  };
}

/**
 * Refined tactile haptic vibration sequences (in milliseconds) for mobile devices:
 * subtle short double-pulse for doctor card transitions and micro-ticks for reminder toggle.
 */
export const HAPTIC_PATTERNS = {
  switchNext: [12, 24, 8] as readonly number[],
  switchPrev: [10, 22, 8] as readonly number[],
  toggleOn: [10, 18, 14] as readonly number[],
  toggleOff: [8] as readonly number[],
} as const;

export type HapticPatternKey = keyof typeof HAPTIC_PATTERNS;

export interface HapticEnv {
  navigator?: { vibrate?: (pattern: number | number[]) => boolean; maxTouchPoints?: number };
  isTouchDevice?: boolean;
  reducedMotion?: boolean;
}

/**
 * Triggers a subtle haptic vibration sequence on touch/mobile devices when supported
 * and reduced-motion is not active. Returns true if vibration was invoked.
 */
export function triggerDeckHaptic(patternKey: HapticPatternKey, env?: HapticEnv): boolean {
  if (env?.reducedMotion) return false;
  const nav = env?.navigator ?? (typeof navigator !== 'undefined' ? navigator : undefined);
  if (!nav || typeof nav.vibrate !== 'function') return false;

  let isMobileTouch = env?.isTouchDevice;
  if (isMobileTouch === undefined) {
    const coarsePointer =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    const touchPoints = typeof nav.maxTouchPoints === 'number' && nav.maxTouchPoints > 0;
    const hasTouchEvent = typeof window !== 'undefined' && 'ontouchstart' in window;
    isMobileTouch = Boolean(coarsePointer || touchPoints || hasTouchEvent);
  }
  if (!isMobileTouch) return false;

  try {
    return Boolean(nav.vibrate([...HAPTIC_PATTERNS[patternKey]]));
  } catch {
    return false;
  }
}

/**
 * Computes the circular depth slot (0 = active front card, 1 = next peeking card, etc.)
 * for an item in a stacked card deck.
 */
export function getRelativeStackOrder(index: number, activeIndex: number, total: number): number {
  if (total <= 0) return 0;
  return (((index - activeIndex) % total) + total) % total;
}

/**
 * Circularly advances or rewinds the active deck index by delta.
 */
export function stepDeckIndex(current: number, delta: number, total: number): number {
  if (total <= 0) return 0;
  return (((current + delta) % total) + total) % total;
}

/**
 * Hydrates the 5-card Next Appointment deck with live navigation targets from the
 * authenticated patient's booked upcoming appointments so every Join / View Details CTA
 * resolves to a working consultation room or appointment detail route.
 */
export function buildAppointmentDeck(
  upcomingAppointments: Array<{ id: string; practitionerId?: string; practitionerName?: string }> = [],
): NextAppointmentDeckItem[] {
  const list = upcomingAppointments || [];
  return NEXT_APPOINTMENT_DECK_DATA.map((card, idx) => {
    const exactMatch = list.find(
      (a) =>
        (a.practitionerId && a.practitionerId === card.practitionerId) ||
        (a.practitionerName && a.practitionerName.toLowerCase() === card.doctorName.toLowerCase()),
    );
    const slotMatch = exactMatch || list[idx] || list[0];
    if (!slotMatch) return card;
    return {
      ...card,
      joinTo: `/consult/${slotMatch.id}`,
      detailsTo: `/appointments/${slotMatch.id}`,
    };
  });
}


