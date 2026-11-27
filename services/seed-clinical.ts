import type { AppointmentRecord, AppointmentStore } from './appointment-service.ts';
import type { PrescriptionRecord, PrescriptionStore } from './prescription-service.ts';

/**
 * Seeds realistic demo appointments (5 upcoming + 5 completed) and 5 finalized
 * previous prescriptions for Alex Morgan (pat-alex) when DEMO_DATA !== 'false'.
 *
 * Timestamps are deliberately placed off the 5-minute grid and outside the
 * 09:00-12:00 / 14:00-17:00 generated practitioner slot windows so they never
 * collide with dynamic booking tests or practitioner availability slots.
 */
export function seedClinicalDemoData(
  appointmentStore: AppointmentStore,
  prescriptionStore: PrescriptionStore,
): void {
  const now = Date.now();
  const minute = 60_000;
  const day = 24 * 60 * minute;

  const atDayOffset = (daysFromNow: number, hour: number, min: number): Date => {
    const d = new Date(now + daysFromNow * day);
    d.setHours(hour, min, 15, 0); // :15s ensures zero collision with generated :00s slot timestamps
    return d;
  };

  // 1) 5 Upcoming Confirmed Appointments for Alex Morgan (pat-alex)
  // First appointment runs [now - 21m, now + 9m]: active & immediately joinable,
  // and finishes strictly before practitioner-service's generated slots (starting >= now + 10m).
  const upcomingSpecs: Array<{
    id: string;
    practitionerId: string;
    practitionerName: string;
    specialty: string;
    start: Date;
    reason: string;
    rescheduled?: boolean;
  }> = [
    {
      id: 'apt-demo-up-1',
      practitionerId: 'prc-meera',
      practitionerName: 'Dr. Meera Iyer',
      specialty: 'General Medicine',
      start: new Date(now - 21 * minute),
      reason: 'Quarterly preventive wellness & blood pressure review',
    },
    {
      id: 'apt-demo-up-2',
      practitionerId: 'prc-james',
      practitionerName: 'Dr. James Okafor',
      specialty: 'Dermatology',
      start: atDayOffset(1, 18, 15),
      reason: 'Seasonal eczema flare-up and topical barrier evaluation',
    },
    {
      id: 'apt-demo-up-3',
      practitionerId: 'prc-rohan',
      practitionerName: 'Dr. Rohan Kulkarni',
      specialty: 'Cardiology',
      start: atDayOffset(3, 18, 45),
      reason: 'Fasting lipid panel, ECG & blood pressure optimization',
      rescheduled: true,
    },
    {
      id: 'apt-demo-up-4',
      practitionerId: 'prc-sofia',
      practitionerName: 'Dr. Sofia Lindqvist',
      specialty: 'Pediatrics',
      start: atDayOffset(5, 19, 15),
      reason: 'Family immunization schedule & travel health guidance',
    },
    {
      id: 'apt-demo-up-5',
      practitionerId: 'prc-ananya',
      practitionerName: 'Dr. Ananya Menon',
      specialty: 'Pulmonology',
      start: atDayOffset(8, 18, 30),
      reason: 'Chest X-ray follow-up & seasonal airway care review',
    },
  ];

  for (const spec of upcomingSpecs) {
    const startIso = spec.start.toISOString();
    const endIso = new Date(spec.start.getTime() + 30 * minute).toISOString();
    const record: AppointmentRecord = {
      id: spec.id,
      patientId: 'pat-alex',
      patientName: 'Alex Morgan',
      practitionerId: spec.practitionerId,
      practitionerName: spec.practitionerName,
      specialty: spec.specialty,
      slotId: `seed-slot-${spec.id}`,
      startTime: startIso,
      endTime: endIso,
      status: 'CONFIRMED',
      rescheduled: Boolean(spec.rescheduled),
      roomId: `hc-room-${spec.id.slice(-4)}`,
      reason: spec.reason,
      summary: null,
      cancelReason: null,
      createdAt: new Date(now - 2 * day).toISOString(),
      startedAt: null,
      completedAt: null,
      cancelledAt: null,
    };
    appointmentStore.appointments.set(record.id, record);
    appointmentStore.slotKeys.set(`${record.practitionerId}|${spec.start.getTime()}`, record.id);
    appointmentStore.patientKeys.set(`${record.patientId}|${spec.start.getTime()}`, record.id);
  }

  // 2) 5 Completed Past Appointments + 5 Finalized Previous Prescriptions for Alex Morgan (pat-alex)
  const completedRxSpecs: Array<{
    apptId: string;
    rxId: string;
    daysAgo: number;
    practitionerId: string;
    practitionerName: string;
    specialty: string;
    reason: string;
    summary: string;
    notes: string;
    items: PrescriptionRecord['items'];
  }> = [
    {
      apptId: 'apt-demo-past-1',
      rxId: 'rx-demo-1',
      daysAgo: 4,
      practitionerId: 'prc-meera',
      practitionerName: 'Dr. Meera Iyer',
      specialty: 'General Medicine',
      reason: 'Persistent seasonal allergic rhinitis',
      summary: 'Mild seasonal allergic rhinitis without lower respiratory involvement. Recommended non-drowsy antihistamine and saline spray.',
      notes: 'Avoid late-evening pollen exposure; hydrate well and reassess in 2 weeks if nasal congestion persists.',
      items: [
        {
          medicineName: 'Cetirizine Dihydrochloride',
          dosage: '10 mg',
          frequency: 'Once daily at night',
          duration: '14 days',
          instructions: 'Take after dinner with water',
        },
        {
          medicineName: 'Isotonic Saline Nasal Spray',
          dosage: '2 sprays each nostril',
          frequency: 'Twice daily',
          duration: '14 days',
          instructions: 'Use morning and before bedtime',
        },
      ],
    },
    {
      apptId: 'apt-demo-past-2',
      rxId: 'rx-demo-2',
      daysAgo: 12,
      practitionerId: 'prc-james',
      practitionerName: 'Dr. James Okafor',
      specialty: 'Dermatology',
      reason: 'Dry forearm dermatitis patch',
      summary: 'Localized mild contact dermatitis on left forearm. Prescribed short-course mild steroid cream with ceramide emollient.',
      notes: 'Apply moisturizer liberally within 3 minutes after showering; avoid fragranced soaps.',
      items: [
        {
          medicineName: 'Hydrocortisone 1% Cream',
          dosage: 'Thin layer',
          frequency: 'Twice daily',
          duration: '7 days',
          instructions: 'Apply only to affected forearm area',
        },
        {
          medicineName: 'Ceramide Barrier Repair Lotion',
          dosage: 'Generous amount',
          frequency: 'Twice daily',
          duration: '30 days',
          instructions: 'Apply daily for ongoing skin barrier protection',
        },
      ],
    },
    {
      apptId: 'apt-demo-past-3',
      rxId: 'rx-demo-3',
      daysAgo: 26,
      practitionerId: 'prc-meera',
      practitionerName: 'Dr. Meera Iyer',
      specialty: 'General Medicine',
      reason: 'Routine Vitamin D and B12 deficiency review',
      summary: 'Lab review confirmed mild Vitamin D insufficiency (21 ng/mL). Started weekly cholecalciferol supplementation.',
      notes: 'Repeat 25-OH Vitamin D blood test after completing the 8-week supplementation cycle.',
      items: [
        {
          medicineName: 'Cholecalciferol (Vitamin D3)',
          dosage: '60,000 IU',
          frequency: 'Once weekly',
          duration: '8 weeks',
          instructions: 'Take with a meal containing healthy fats',
        },
        {
          medicineName: 'Methylcobalamin (Vitamin B12)',
          dosage: '1500 mcg',
          frequency: 'Once daily',
          duration: '30 days',
          instructions: 'Take after breakfast',
        },
      ],
    },
    {
      apptId: 'apt-demo-past-4',
      rxId: 'rx-demo-4',
      daysAgo: 44,
      practitionerId: 'prc-sofia',
      practitionerName: 'Dr. Sofia Lindqvist',
      specialty: 'Pediatrics',
      reason: 'Viral upper respiratory tract care & family guidance',
      summary: 'Self-limiting viral pharyngitis. Supportive antipyretic therapy and oral rehydration recommended.',
      notes: 'Seek immediate medical review if fever exceeds 102°F for more than 48 hours or breathing feels labored.',
      items: [
        {
          medicineName: 'Paracetamol (Acetaminophen)',
          dosage: '500 mg',
          frequency: 'Every 6–8 hours as needed',
          duration: '5 days',
          instructions: 'Do not exceed 4 tablets in 24 hours; take after food',
        },
        {
          medicineName: 'Oral Rehydration Salts (WHO Formula)',
          dosage: '1 sachet in 1L water',
          frequency: 'Sip through the day',
          duration: '3 days',
          instructions: 'Use fresh solution within 24 hours of mixing',
        },
      ],
    },
    {
      apptId: 'apt-demo-past-5',
      rxId: 'rx-demo-5',
      daysAgo: 68,
      practitionerId: 'prc-meera',
      practitionerName: 'Dr. Meera Iyer',
      specialty: 'General Medicine',
      reason: 'Post-travel mild acid reflux and gastritis',
      summary: 'Uncomplicated acute acid reflux following travel dietary changes. Prescribed short PPI course with meal timing advice.',
      notes: 'Avoid late-night spicy meals and caffeine after 4 PM; elevate head of bed slightly if symptoms recur.',
      items: [
        {
          medicineName: 'Pantoprazole Gastro-Resistant',
          dosage: '40 mg',
          frequency: 'Once daily',
          duration: '14 days',
          instructions: 'Take 30 minutes before breakfast on an empty stomach',
        },
      ],
    },
  ];

  for (const spec of completedRxSpecs) {
    const start = atDayOffset(-spec.daysAgo, 10, 15);
    const end = new Date(start.getTime() + 30 * minute);
    const finalizedAt = new Date(end.getTime() + 10 * minute).toISOString();

    const appt: AppointmentRecord = {
      id: spec.apptId,
      patientId: 'pat-alex',
      patientName: 'Alex Morgan',
      practitionerId: spec.practitionerId,
      practitionerName: spec.practitionerName,
      specialty: spec.specialty,
      slotId: `seed-slot-${spec.apptId}`,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      status: 'COMPLETED',
      rescheduled: false,
      roomId: `hc-room-${spec.apptId.slice(-4)}`,
      reason: spec.reason,
      summary: spec.summary,
      cancelReason: null,
      createdAt: new Date(start.getTime() - 2 * day).toISOString(),
      startedAt: start.toISOString(),
      completedAt: end.toISOString(),
      cancelledAt: null,
    };
    appointmentStore.appointments.set(appt.id, appt);

    const rx: PrescriptionRecord = {
      id: spec.rxId,
      appointmentId: spec.apptId,
      patientId: 'pat-alex',
      patientName: 'Alex Morgan',
      practitionerId: spec.practitionerId,
      practitionerName: spec.practitionerName,
      status: 'FINALIZED',
      notes: spec.notes,
      items: spec.items,
      createdAt: end.toISOString(),
      updatedAt: finalizedAt,
      finalizedAt,
    };
    prescriptionStore.prescriptions.set(rx.id, rx);
    prescriptionStore.byAppointmentId.set(rx.appointmentId, rx.id);
  }

  // 3) 5+ Week Historical Appointments & Finalized Prescriptions for the 4 additional demo patients
  // (Priya Shah, Arjun Deshmukh, Kavya Nair, Vikram Rao) so all 5 demo accounts have complete
  // longitudinal prescription histories for the Prescription Analyzer & Emergency Chatbot.
  const additionalPatientRxSpecs: Array<{
    patientId: string;
    patientName: string;
    apptId: string;
    rxId: string;
    daysAgo: number;
    practitionerId: string;
    practitionerName: string;
    specialty: string;
    reason: string;
    summary: string;
    notes: string;
    items: PrescriptionRecord['items'];
  }> = [
    // Priya Shah (Asthma / Bronchospasm emergency profile — Beta-blocker & Aspirin allergy)
    {
      patientId: 'pat-priya',
      patientName: 'Priya Shah',
      apptId: 'apt-priya-w1',
      rxId: 'rx-priya-1',
      daysAgo: 37,
      practitionerId: 'prc-meera',
      practitionerName: 'Dr. Meera Iyer',
      specialty: 'General Medicine',
      reason: 'Persistent nocturnal cough and mild expiratory wheeze',
      summary: 'Chest X-ray showed mild peribronchial thickening without consolidation. Initiated rescue bronchodilator and daily controller inhaler.',
      notes: 'STRICT ALLERGY: Avoid aspirin, NSAIDs, and beta-blockers. Use spacer with inhaler and rinse mouth after controller puffs.',
      items: [
        {
          medicineName: 'Salbutamol Sulfate MDI (100 mcg)',
          dosage: '200 mcg (2 puffs)',
          frequency: 'Every 4–6 hours as needed for wheezing',
          duration: '30 days (rescue)',
          instructions: 'Administer via valved holding spacer during acute chest tightness',
        },
        {
          medicineName: 'Budesonide / Formoterol DPI',
          dosage: '200 mcg / 6 mcg',
          frequency: 'Twice daily',
          duration: '30 days',
          instructions: 'Rinse mouth and gargle with water after each inhalation',
        },
      ],
    },
    {
      patientId: 'pat-priya',
      patientName: 'Priya Shah',
      apptId: 'apt-priya-w3',
      rxId: 'rx-priya-2',
      daysAgo: 20,
      practitionerId: 'prc-meera',
      practitionerName: 'Dr. Meera Iyer',
      specialty: 'General Medicine',
      reason: 'Elevated IgE (420 IU/mL) and allergic eosinophilic asthma review',
      summary: 'Spirometry confirmed +16% bronchodilator reversibility. Added evening leukotriene modifier to control nocturnal symptoms.',
      notes: 'Continue peak flow logging morning and evening; seek emergency care if SpO2 falls below 93% or rescue puffs fail to relieve wheezing.',
      items: [
        {
          medicineName: 'Montelukast Sodium',
          dosage: '10 mg',
          frequency: 'Once daily at bedtime',
          duration: '30 days',
          instructions: 'Take in the evening for nocturnal airway hyperreactivity',
        },
      ],
    },
    {
      patientId: 'pat-priya',
      patientName: 'Priya Shah',
      apptId: 'apt-priya-w5',
      rxId: 'rx-priya-3',
      daysAgo: 5,
      practitionerId: 'prc-meera',
      practitionerName: 'Dr. Meera Iyer',
      specialty: 'General Medicine',
      reason: 'Monsoon humidity asthma flare-up (PEF dip to 290 L/min)',
      summary: 'Follow-up Chest X-ray clear; short 5-day oral corticosteroid taper prescribed to stabilize reactive airway flare.',
      notes: 'Take steroid tablets after breakfast; keep Salbutamol MDI accessible at all times.',
      items: [
        {
          medicineName: 'Prednisolone Oral Tablet',
          dosage: '30 mg',
          frequency: 'Once daily in the morning',
          duration: '5 days',
          instructions: 'Take immediately after breakfast to minimize gastric upset',
        },
      ],
    },

    // Arjun Deshmukh (Type 2 Diabetes + Stage 2 Hypertension — Penicillin allergy)
    {
      patientId: 'pat-arjun',
      patientName: 'Arjun Deshmukh',
      apptId: 'apt-arjun-w1',
      rxId: 'rx-arjun-1',
      daysAgo: 38,
      practitionerId: 'prc-meera',
      practitionerName: 'Dr. Meera Iyer',
      specialty: 'General Medicine',
      reason: 'Elevated HbA1c (8.1%) and Stage 2 hypertension review',
      summary: 'Chest X-ray CTR 0.50 with mild LV prominence. Optimized ARB plus extended-release Metformin for glycemic and renal protection.',
      notes: 'PENICILLIN ALLERGY DOCUMENTED. Monitor fasting capillary glucose and morning BP daily.',
      items: [
        {
          medicineName: 'Telmisartan',
          dosage: '40 mg',
          frequency: 'Once daily in the morning',
          duration: '60 days',
          instructions: 'Take at the same time each morning; recheck serum potassium in 4 weeks',
        },
        {
          medicineName: 'Metformin Hydrochloride XR',
          dosage: '500 mg',
          frequency: 'Twice daily with meals',
          duration: '60 days',
          instructions: 'Swallow whole after breakfast and dinner',
        },
      ],
    },
    {
      patientId: 'pat-arjun',
      patientName: 'Arjun Deshmukh',
      apptId: 'apt-arjun-w3',
      rxId: 'rx-arjun-2',
      daysAgo: 21,
      practitionerId: 'prc-meera',
      practitionerName: 'Dr. Meera Iyer',
      specialty: 'General Medicine',
      reason: 'Morning BP surges (164/98 mmHg) and LDL 138 mg/dL',
      summary: 'Added calcium-channel blocker for morning hypertension surges and moderate-intensity statin for diabetic cardiovascular protection.',
      notes: 'Watch for ankle swelling or dizziness on standing; maintain low-sodium diet (<2 g/day).',
      items: [
        {
          medicineName: 'Amlodipine Besylate',
          dosage: '5 mg',
          frequency: 'Once daily at night',
          duration: '45 days',
          instructions: 'Take after dinner to blunt early-morning blood pressure spikes',
        },
        {
          medicineName: 'Atorvastatin Calcium',
          dosage: '20 mg',
          frequency: 'Once daily at bedtime',
          duration: '60 days',
          instructions: 'Report any unexplained muscle ache immediately',
        },
      ],
    },
    {
      patientId: 'pat-arjun',
      patientName: 'Arjun Deshmukh',
      apptId: 'apt-arjun-w5',
      rxId: 'rx-arjun-3',
      daysAgo: 6,
      practitionerId: 'prc-meera',
      practitionerName: 'Dr. Meera Iyer',
      specialty: 'General Medicine',
      reason: 'Microalbuminuria (ACR 38 mg/g) & glycemic intensification',
      summary: 'Follow-up Chest X-ray stable. Added SGLT2 inhibitor for dual glycemic control and renal/cardiac protection.',
      notes: 'Hydrate adequately; hold during acute febrile illness or prolonged fasting.',
      items: [
        {
          medicineName: 'Empagliflozin',
          dosage: '10 mg',
          frequency: 'Once daily in the morning',
          duration: '30 days',
          instructions: 'Take with or without food in the morning',
        },
      ],
    },

    // Kavya Nair (Healing Left Distal Radius Fracture + Peptic Ulcer History — STRICT NSAID allergy)
    {
      patientId: 'pat-kavya',
      patientName: 'Kavya Nair',
      apptId: 'apt-kavya-w1',
      rxId: 'rx-kavya-1',
      daysAgo: 36,
      practitionerId: 'prc-meera',
      practitionerName: 'Dr. Meera Iyer',
      specialty: 'General Medicine',
      reason: 'Acute left distal radius hairline fracture pain management',
      summary: 'Wrist X-ray confirmed undisplaced distal radius fracture. Prescribed strictly NSAID-free analgesia with gastro-protection due to peptic ulcer history.',
      notes: 'CRITICAL: Do NOT use Ibuprofen, Diclofenac, Aceclofenac, or Aspirin. Keep volar splint dry and elevate hand.',
      items: [
        {
          medicineName: 'Paracetamol (Acetaminophen)',
          dosage: '650 mg',
          frequency: 'Every 8 hours as needed for pain',
          duration: '10 days',
          instructions: 'Do not exceed 3,000 mg in 24 hours; take after food',
        },
        {
          medicineName: 'Pantoprazole Gastro-Resistant',
          dosage: '40 mg',
          frequency: 'Once daily before breakfast',
          duration: '30 days',
          instructions: 'Take 30 minutes before morning meal for gastric mucosal protection',
        },
      ],
    },
    {
      patientId: 'pat-kavya',
      patientName: 'Kavya Nair',
      apptId: 'apt-kavya-w3',
      rxId: 'rx-kavya-2',
      daysAgo: 19,
      practitionerId: 'prc-meera',
      practitionerName: 'Dr. Meera Iyer',
      specialty: 'General Medicine',
      reason: 'Low Vitamin D (19 ng/mL) and fracture bone-healing support',
      summary: 'Week 3 wrist X-ray showed intact alignment. Started calcium citrate + Vitamin D3 supplementation for fracture callus formation.',
      notes: 'Separate calcium tablet by 2 hours from iron-rich meals; continue gentle finger range-of-motion exercises.',
      items: [
        {
          medicineName: 'Calcium Citrate Malate + Vitamin D3',
          dosage: '500 mg / 400 IU',
          frequency: 'Twice daily',
          duration: '60 days',
          instructions: 'Take after lunch and dinner',
        },
        {
          medicineName: 'Cholecalciferol (Vitamin D3)',
          dosage: '60,000 IU',
          frequency: 'Once weekly',
          duration: '8 weeks',
          instructions: 'Take with a meal containing healthy fats',
        },
      ],
    },
    {
      patientId: 'pat-kavya',
      patientName: 'Kavya Nair',
      apptId: 'apt-kavya-w5',
      rxId: 'rx-kavya-3',
      daysAgo: 4,
      practitionerId: 'prc-james',
      practitionerName: 'Dr. James Okafor',
      specialty: 'Dermatology',
      reason: 'Splint contact skin irritation & post-physio ache support',
      summary: 'Week 5 wrist X-ray confirms bridging callus. Prescribed gentle topical barrier care for splint irritation; reiterate strict NSAID avoidance.',
      notes: 'Use Paracetamol 650 mg only if post-physiotherapy wrist soreness flares.',
      items: [
        {
          medicineName: 'Calamine & Ceramide Soothing Emollient',
          dosage: 'Thin layer',
          frequency: 'Twice daily',
          duration: '14 days',
          instructions: 'Apply to clean dry forearm skin after splint removal',
        },
      ],
    },

    // Vikram Rao (Community-Acquired Pneumonia recovery + intermittent tachycardia — Sulfa allergy)
    {
      patientId: 'pat-vikram',
      patientName: 'Vikram Rao',
      apptId: 'apt-vikram-w1',
      rxId: 'rx-vikram-1',
      daysAgo: 37,
      practitionerId: 'prc-meera',
      practitionerName: 'Dr. Meera Iyer',
      specialty: 'General Medicine',
      reason: 'Right lower lobe pneumonia (Chest X-ray consolidation, CRP 84)',
      summary: 'Confirmed Streptococcus pneumoniae RLL consolidation sensitive to beta-lactams and macrolides. Completed sulfa-free dual antibiotic therapy.',
      notes: 'SULFONAMIDE ALLERGY DOCUMENTED. Complete full 7-day antibiotic course; monitor SpO2 twice daily.',
      items: [
        {
          medicineName: 'Amoxicillin + Clavulanic Acid',
          dosage: '625 mg',
          frequency: 'Every 8 hours',
          duration: '7 days',
          instructions: 'Take at the start of meals to reduce GI intolerance',
        },
        {
          medicineName: 'Azithromycin',
          dosage: '500 mg',
          frequency: 'Once daily',
          duration: '5 days',
          instructions: 'Take 1 hour before or 2 hours after meals',
        },
      ],
    },
    {
      patientId: 'pat-vikram',
      patientName: 'Vikram Rao',
      apptId: 'apt-vikram-w3',
      rxId: 'rx-vikram-2',
      daysAgo: 20,
      practitionerId: 'prc-meera',
      practitionerName: 'Dr. Meera Iyer',
      specialty: 'General Medicine',
      reason: 'Post-pneumonia productive cough clearance (Week 3 X-ray >70% clear)',
      summary: 'CRP dropping rapidly; prescribed short mucolytic and antipyretic PRN while lung recovery completes.',
      notes: 'Hydrate with warm fluids and steam inhalation; repeat Chest X-ray in Week 5 to confirm complete clearance.',
      items: [
        {
          medicineName: 'Acetylcysteine (N-Acetylcysteine)',
          dosage: '600 mg effervescent',
          frequency: 'Once daily',
          duration: '10 days',
          instructions: 'Dissolve in a glass of water after breakfast',
        },
      ],
    },
    {
      patientId: 'pat-vikram',
      patientName: 'Vikram Rao',
      apptId: 'apt-vikram-w5',
      rxId: 'rx-vikram-3',
      daysAgo: 5,
      practitionerId: 'prc-meera',
      practitionerName: 'Dr. Meera Iyer',
      specialty: 'General Medicine',
      reason: 'Week 5 Chest X-ray clearance & residual post-viral dry cough',
      summary: 'Complete radiographic clearance of RLL pneumonia and normalized CRP (4.1 mg/L). Prescribed soothing non-sedating dry cough relief and PRN antipyretic.',
      notes: 'Seek immediate medical care if fever >101.5°F returns, SpO2 <93%, or resting HR sustains >120 bpm.',
      items: [
        {
          medicineName: 'Levodropropizine Oral Syrup',
          dosage: '10 mL (60 mg)',
          frequency: 'Twice daily as needed for dry cough',
          duration: '7 days',
          instructions: 'Avoid sedating decongestants due to intermittent tachycardia',
        },
      ],
    },
  ];

  for (const spec of additionalPatientRxSpecs) {
    const start = atDayOffset(-spec.daysAgo, 19, 45);
    const end = new Date(start.getTime() + 30 * minute);
    const finalizedAt = new Date(end.getTime() + 10 * minute).toISOString();

    const appt: AppointmentRecord = {
      id: spec.apptId,
      patientId: spec.patientId,
      patientName: spec.patientName,
      practitionerId: spec.practitionerId,
      practitionerName: spec.practitionerName,
      specialty: spec.specialty,
      slotId: `seed-slot-${spec.apptId}`,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      status: 'COMPLETED',
      rescheduled: false,
      roomId: `hc-room-${spec.apptId.slice(-4)}`,
      reason: spec.reason,
      summary: spec.summary,
      cancelReason: null,
      createdAt: new Date(start.getTime() - 2 * day).toISOString(),
      startedAt: start.toISOString(),
      completedAt: end.toISOString(),
      cancelledAt: null,
    };
    appointmentStore.appointments.set(appt.id, appt);

    const rx: PrescriptionRecord = {
      id: spec.rxId,
      appointmentId: spec.apptId,
      patientId: spec.patientId,
      patientName: spec.patientName,
      practitionerId: spec.practitionerId,
      practitionerName: spec.practitionerName,
      status: 'FINALIZED',
      notes: spec.notes,
      items: spec.items,
      createdAt: end.toISOString(),
      updatedAt: finalizedAt,
      finalizedAt,
    };
    prescriptionStore.prescriptions.set(rx.id, rx);
    prescriptionStore.byAppointmentId.set(rx.appointmentId, rx.id);
  }
}

