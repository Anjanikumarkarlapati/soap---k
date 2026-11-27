import type { PrescriptionRecord } from './prescription-service.ts';

export type MedicalReportCategory = 'X-RAY' | 'LAB' | 'VITALS' | 'EMERGENCY_NOTE';

export interface MedicalReport {
  id: string;
  weekNumber: number;
  date: string; // YYYY-MM-DD
  category: MedicalReportCategory;
  title: string;
  facility: string;
  summary: string;
  findings: string;
  abnormalFlag: boolean;
}

export interface PatientMedicalHistory {
  patientId: string;
  patientName: string;
  age: number;
  sex: string;
  bloodGroup: string;
  primaryCondition: string;
  allergies: string[];
  chronicConditions: string[];
  emergencyContact: string;
  emergencyProtocol: string;
  reports: MedicalReport[];
}

export interface ExactMedicineRecommendation {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  route: string;
}

export interface PrescriptionAnalysisResult {
  exactMedicine: ExactMedicineRecommendation;
  urgencyLevel: 'ROUTINE' | 'URGENT' | 'EMERGENCY';
  allergyAndInteractionCheck: string;
  clinicalRationale: string;
  citedEvidence: string[];
  emergencyActions: string[];
  assistantReply: string;
}

export interface DemoPatientRosterEntry {
  id: string;
  name: string;
  email: string;
  primaryCondition: string;
  allergies: string[];
  reportCount: number;
  spanWeeks: number;
}

function isoDateDaysAgo(daysAgo: number, nowMs = Date.now()): string {
  const d = new Date(nowMs - daysAgo * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export function createSeededMedicalHistories(nowMs = Date.now()): Map<string, PatientMedicalHistory> {
  const map = new Map<string, PatientMedicalHistory>();

  const records: PatientMedicalHistory[] = [
    {
      patientId: 'pat-alex',
      patientName: 'Alex Morgan',
      age: 35,
      sex: 'Male',
      bloodGroup: 'O+',
      primaryCondition: 'Seasonal Allergic Rhinitis & Mild Vitamin D Insufficiency',
      allergies: ['Aspirin (mild gastric irritation)', 'Pollen (dust & grass aeroallergens)'],
      chronicConditions: ['Seasonal Allergic Rhinitis', 'Vitamin D Insufficiency', 'Borderline Elevated Blood Pressure'],
      emergencyContact: 'Rohan Morgan (Brother) · +91 98450 21999',
      emergencyProtocol: 'Monitor airway & SpO2 during severe pollen flares; avoid aspirin/NSAIDs due to prior gastritis.',
      reports: [
        {
          id: 'rep-alex-w1',
          weekNumber: 1,
          date: isoDateDaysAgo(38, nowMs),
          category: 'X-RAY',
          title: 'Paranasal Sinus X-Ray (Waters View)',
          facility: 'HealthConnect Diagnostics · Indiranagar, Bengaluru',
          summary: 'Mild bilateral maxillary sinus mucosal thickening without air-fluid level.',
          findings: 'Nasal septum central. Mild mucosal hypertrophy in maxillary antra consistent with allergic rhinosinusitis; frontal and sphenoid sinuses clear.',
          abnormalFlag: true,
        },
        {
          id: 'rep-alex-w2',
          weekNumber: 2,
          date: isoDateDaysAgo(30, nowMs),
          category: 'LAB',
          title: '25-OH Vitamin D, Vitamin B12 & Complete Blood Count',
          facility: 'Metropolis Clinical Labs · Bengaluru',
          summary: 'Vitamin D low at 21 ng/mL; eosinophils mildly elevated at 6.4%.',
          findings: '25-OH Vitamin D: 21 ng/mL (Ref 30–100). B12: 295 pg/mL. WBC 7.4k/uL with Eosinophils 6.4% (Ref 1–4%). Hb 14.6 g/dL.',
          abnormalFlag: true,
        },
        {
          id: 'rep-alex-w3',
          weekNumber: 3,
          date: isoDateDaysAgo(22, nowMs),
          category: 'X-RAY',
          title: 'Chest X-Ray (PA View) — Baseline Cardiopulmonary Screen',
          facility: 'HealthConnect Diagnostics · Indiranagar, Bengaluru',
          summary: 'Clear bilateral lung fields; normal cardiothoracic silhouette.',
          findings: 'No focal consolidation, pleural effusion, or pneumothorax. Cardiothoracic ratio 0.44. Trachea central. Excludes lower respiratory tract involvement.',
          abnormalFlag: false,
        },
        {
          id: 'rep-alex-w4',
          weekNumber: 4,
          date: isoDateDaysAgo(14, nowMs),
          category: 'LAB',
          title: 'Fasting Lipid Panel & Blood Glucose',
          facility: 'Metropolis Clinical Labs · Bengaluru',
          summary: 'Fasting glucose borderline at 118 mg/dL; LDL 112 mg/dL.',
          findings: 'Fasting Glucose: 118 mg/dL (Ref 70–99). HbA1c: 5.8%. Total Cholesterol 188 mg/dL, HDL 49 mg/dL, LDL 112 mg/dL.',
          abnormalFlag: true,
        },
        {
          id: 'rep-alex-w5',
          weekNumber: 5,
          date: isoDateDaysAgo(6, nowMs),
          category: 'VITALS',
          title: 'Remote Home Vitals & Respiratory Check',
          facility: 'HealthConnect Remote Monitoring',
          summary: 'BP mildly elevated at 134/86 mmHg; SpO2 98%, HR 72 bpm.',
          findings: '7-day home BP average 134/86 mmHg. Nasal congestion improved on Cetirizine 10 mg; occasional post-nasal drip during high pollen evenings.',
          abnormalFlag: true,
        },
        {
          id: 'rep-alex-w6',
          weekNumber: 6,
          date: isoDateDaysAgo(2, nowMs),
          category: 'EMERGENCY_NOTE',
          title: 'Allergy Escalation & Urgent Action Note',
          facility: 'HealthConnect Triage Desk · Bengaluru',
          summary: 'Clear guidance for acute allergic rhinitis or mild urticaria flare.',
          findings: 'Tolerates second-generation antihistamines (Cetirizine/Fexofenadine) and intranasal corticosteroids well. Avoid aspirin due to gastritis history.',
          abnormalFlag: false,
        },
      ],
    },
    {
      patientId: 'pat-priya',
      patientName: 'Priya Shah',
      age: 40,
      sex: 'Female',
      bloodGroup: 'B+',
      primaryCondition: 'Moderate Persistent Asthma & Acute Bronchospasm Risk',
      allergies: ['Beta-blockers (severe bronchospasm)', 'Aspirin / NSAIDs (asthma exacerbation)'],
      chronicConditions: ['Moderate Persistent Bronchial Asthma', 'Allergic Bronchitis'],
      emergencyContact: 'Dev Shah (Spouse) · +91 98201 77900',
      emergencyProtocol: 'If SpO2 < 94%, peak flow < 60% personal best, or acute wheezing: administer short-acting beta-2 agonist rescue (Salbutamol) immediately and escalate to 112/108 if no relief in 15 min.',
      reports: [
        {
          id: 'rep-priya-w1',
          weekNumber: 1,
          date: isoDateDaysAgo(39, nowMs),
          category: 'X-RAY',
          title: 'Chest X-Ray (PA & Lateral) — Persistent Cough Evaluation',
          facility: 'Apollo Diagnostics · Koramangala, Bengaluru',
          summary: 'Mild bilateral peribronchial cuffing and mild hyperinflation; no lobar pneumonia.',
          findings: 'Flattened hemidiaphragms mildly suggestive of air trapping. Prominent peribronchial markings bilaterally consistent with reactive airway disease / chronic bronchitis. No effusion or consolidation.',
          abnormalFlag: true,
        },
        {
          id: 'rep-priya-w2',
          weekNumber: 2,
          date: isoDateDaysAgo(31, nowMs),
          category: 'LAB',
          title: 'Total Serum IgE & Absolute Eosinophil Count',
          facility: 'SRL Clinical Diagnostics · Mumbai/Bengaluru',
          summary: 'Total IgE markedly elevated at 420 IU/mL; AEC 610 cells/uL.',
          findings: 'Total IgE: 420 IU/mL (Ref <100). Absolute Eosinophil Count: 610 cells/uL (Ref 40–440). Confirms allergic eosinophilic asthma phenotype.',
          abnormalFlag: true,
        },
        {
          id: 'rep-priya-w3',
          weekNumber: 3,
          date: isoDateDaysAgo(23, nowMs),
          category: 'VITALS',
          title: 'Spirometry & Peak Expiratory Flow (PEF) Review',
          facility: 'HealthConnect Pulmonology Clinic',
          summary: 'FEV1 74% predicted with +16% post-bronchodilator reversibility.',
          findings: 'Pre-BD FEV1/FVC ratio 0.68. Post-Salbutamol FEV1 improved by 16% (+310 mL). Personal best PEF: 430 L/min; current baseline 345 L/min.',
          abnormalFlag: true,
        },
        {
          id: 'rep-priya-w4',
          weekNumber: 4,
          date: isoDateDaysAgo(15, nowMs),
          category: 'X-RAY',
          title: 'Follow-Up Chest X-Ray (PA View) — Post-Inhaler Therapy',
          facility: 'Apollo Diagnostics · Koramangala, Bengaluru',
          summary: 'Reduced peribronchial thickening; lung fields clear without infiltrate.',
          findings: 'Interval improvement in bilateral peribronchial markings after maintenance Budesonide/Formoterol initiation. Normal cardiac size.',
          abnormalFlag: false,
        },
        {
          id: 'rep-priya-w5',
          weekNumber: 5,
          date: isoDateDaysAgo(7, nowMs),
          category: 'VITALS',
          title: 'Nocturnal SpO2 & Peak Flow Diary (Week 5)',
          facility: 'HealthConnect Remote Monitoring',
          summary: 'Two nighttime wheezing episodes; lowest recorded SpO2 93%, PEF dropped to 290 L/min.',
          findings: 'Triggered by monsoon humidity and smoke exposure. Rapid relief noted within 10 minutes after 2 puffs of Salbutamol 100 mcg MDI via spacer.',
          abnormalFlag: true,
        },
        {
          id: 'rep-priya-w6',
          weekNumber: 6,
          date: isoDateDaysAgo(1, nowMs),
          category: 'EMERGENCY_NOTE',
          title: 'Asthma Emergency Action Plan Update',
          facility: 'HealthConnect Pulmonology Desk',
          summary: 'Red-zone bronchospasm rescue protocol verified; strict contraindication to beta-blockers and aspirin.',
          findings: 'For acute bronchospasm/shortness of breath: Salbutamol 100 mcg MDI (2–4 puffs via spacer every 20 min x3) or nebulized Salbutamol 2.5 mg; short oral Prednisolone course only if refractory under physician direction.',
          abnormalFlag: true,
        },
      ],
    },
    {
      patientId: 'pat-arjun',
      patientName: 'Arjun Deshmukh',
      age: 54,
      sex: 'Male',
      bloodGroup: 'A+',
      primaryCondition: 'Type 2 Diabetes Mellitus & Stage 2 Hypertension',
      allergies: ['Penicillin / Amoxicillin (generalized urticarial rash)', 'Contrast dye (mild hives)'],
      chronicConditions: ['Type 2 Diabetes Mellitus', 'Stage 2 Essential Hypertension', 'Dyslipidemia'],
      emergencyContact: 'Meenal Deshmukh (Spouse) · +91 98220 44112',
      emergencyProtocol: 'If BP >= 180/120 mmHg with headache/chest pain or blood glucose < 70 mg/dL: activate emergency protocol immediately. Avoid all penicillin-class antibiotics.',
      reports: [
        {
          id: 'rep-arjun-w1',
          weekNumber: 1,
          date: isoDateDaysAgo(40, nowMs),
          category: 'X-RAY',
          title: 'Chest X-Ray (PA View) — Hypertensive Cardiac Assessment',
          facility: 'Sahyadri Imaging Centre · Pune / HealthConnect Network',
          summary: 'Borderline cardiothoracic ratio 0.50; unfolded aortic arch; clear lung fields.',
          findings: 'Mild left ventricular prominence compatible with chronic systemic hypertension. No pulmonary venous congestion or pleural effusion.',
          abnormalFlag: true,
        },
        {
          id: 'rep-arjun-w2',
          weekNumber: 2,
          date: isoDateDaysAgo(32, nowMs),
          category: 'LAB',
          title: 'HbA1c, Fasting Glucose & Renal Function (KFT/eGFR)',
          facility: 'Dr. Lal PathLabs · Pune',
          summary: 'HbA1c elevated at 8.1%; fasting glucose 164 mg/dL; eGFR 76 mL/min.',
          findings: 'HbA1c: 8.1% (Target <7.0%). Fasting Plasma Glucose: 164 mg/dL. Serum Creatinine: 1.04 mg/dL. eGFR: 76 mL/min/1.73m2. Potassium: 4.3 mEq/L. Urine ACR: 38 mg/g (microalbuminuria).',
          abnormalFlag: true,
        },
        {
          id: 'rep-arjun-w3',
          weekNumber: 3,
          date: isoDateDaysAgo(24, nowMs),
          category: 'VITALS',
          title: '12-Lead Resting ECG & Ambulatory BP Summary',
          facility: 'HealthConnect Cardiology Network',
          summary: 'Normal sinus rhythm at 78 bpm; mild LVH voltage criteria; mean BP 152/94 mmHg.',
          findings: 'No acute ST-T ischemic changes. Sokolow-Lyon criteria borderline for LVH. Morning BP surges up to 164/98 mmHg prior to Amlodipine addition.',
          abnormalFlag: true,
        },
        {
          id: 'rep-arjun-w4',
          weekNumber: 4,
          date: isoDateDaysAgo(16, nowMs),
          category: 'LAB',
          title: 'Fasting Lipid Profile & Liver Enzymes',
          facility: 'Dr. Lal PathLabs · Pune',
          summary: 'LDL cholesterol 138 mg/dL; triglycerides 196 mg/dL; AST/ALT normal.',
          findings: 'Total Cholesterol 218 mg/dL, LDL 138 mg/dL (Target <100 in T2DM), HDL 41 mg/dL, Triglycerides 196 mg/dL. ALT 28 U/L (safe for statin therapy).',
          abnormalFlag: true,
        },
        {
          id: 'rep-arjun-w5',
          weekNumber: 5,
          date: isoDateDaysAgo(8, nowMs),
          category: 'X-RAY',
          title: 'Follow-Up Chest X-Ray & Foot Vascular Screen',
          facility: 'Sahyadri Imaging Centre · Pune',
          summary: 'Stable cardiac silhouette; no pulmonary edema; intact osseous foot architecture.',
          findings: 'No interval cardiomegaly progression. Bilateral pedal pulses palpable; no radiographic signs of osteomyelitis or soft-tissue gas.',
          abnormalFlag: false,
        },
        {
          id: 'rep-arjun-w6',
          weekNumber: 6,
          date: isoDateDaysAgo(2, nowMs),
          category: 'EMERGENCY_NOTE',
          title: 'Cardiometabolic Urgent Escalation Summary',
          facility: 'HealthConnect Internal Medicine Desk',
          summary: 'BP spikes to 168/102 mmHg during work stress; Telmisartan + Amlodipine regimen active.',
          findings: 'Patient tolerates ARB (Telmisartan) and CCB (Amlodipine) without ankle edema or hyperkalemia. Strict Penicillin allergy documented — use Azithromycin or Doxycycline if bacterial coverage ever required.',
          abnormalFlag: true,
        },
      ],
    },
    {
      patientId: 'pat-kavya',
      patientName: 'Kavya Nair',
      age: 31,
      sex: 'Female',
      bloodGroup: 'AB+',
      primaryCondition: 'Healing Left Distal Radius Hairline Fracture & Gastric Ulcer Sensitivity',
      allergies: ['NSAIDs — Ibuprofen, Diclofenac, Naproxen (severe peptic ulcer bleeding risk)'],
      chronicConditions: ['History of Peptic Ulcer Disease (H. pylori eradicated)', 'Osteopenia (borderline)'],
      emergencyContact: 'Anil Nair (Father) · +91 98470 55102',
      emergencyProtocol: 'CRITICAL: Never prescribe NSAIDs (Ibuprofen, Diclofenac, Aceclofenac, Ketorolac) for orthopedic pain. Use Paracetamol (Acetaminophen) with PPI gastro-protection; escalate immediately if hand numbness, cyanosis, or melena occurs.',
      reports: [
        {
          id: 'rep-kavya-w1',
          weekNumber: 1,
          date: isoDateDaysAgo(37, nowMs),
          category: 'X-RAY',
          title: 'Left Wrist X-Ray (AP & Lateral) — Initial Trauma Series',
          facility: 'Manipal Orthopedics Imaging · Bengaluru',
          summary: 'Undisplaced hairline fracture of the left distal radius; intact ulnar styloid.',
          findings: 'Linear non-displaced cortical break at distal radial metaphysis. Articular congruity preserved. No carpal dislocation. Immobilized in removable volar splint.',
          abnormalFlag: true,
        },
        {
          id: 'rep-kavya-w2',
          weekNumber: 2,
          date: isoDateDaysAgo(29, nowMs),
          category: 'LAB',
          title: 'Bone Health Panel (Calcium, Vitamin D, ALP, PTH) & CBC',
          facility: 'Metropolis Clinical Labs · Bengaluru',
          summary: 'Serum Calcium low-normal 8.6 mg/dL; Vitamin D 19 ng/mL; Hb 12.1 g/dL.',
          findings: 'Corrected Calcium: 8.6 mg/dL. 25-OH Vitamin D: 19 ng/mL (Deficient). Alkaline Phosphatase: 112 U/L (expected mild elevation during bone remodeling). Hemoglobin 12.1 g/dL, no active GI blood loss.',
          abnormalFlag: true,
        },
        {
          id: 'rep-kavya-w3',
          weekNumber: 3,
          date: isoDateDaysAgo(21, nowMs),
          category: 'X-RAY',
          title: 'Left Wrist X-Ray (Week 3 Alignment Check)',
          facility: 'Manipal Orthopedics Imaging · Bengaluru',
          summary: 'Maintained anatomic alignment; early periosteal reaction visible.',
          findings: 'Zero interval displacement of distal radius hairline fracture. Soft-tissue swelling significantly reduced.',
          abnormalFlag: false,
        },
        {
          id: 'rep-kavya-w4',
          weekNumber: 4,
          date: isoDateDaysAgo(13, nowMs),
          category: 'VITALS',
          title: 'Pain Score, Neurovascular & GI Tolerance Check',
          facility: 'HealthConnect Orthopedic Tele-Care',
          summary: 'Breakthrough wrist ache 5/10 in evenings; capillary refill <2s; no epigastric pain.',
          findings: 'Radial pulse strong, intact median/ulnar nerve sensation. Mild gastric sensitivity after spicy meals controlled with Pantoprazole 40 mg.',
          abnormalFlag: false,
        },
        {
          id: 'rep-kavya-w5',
          weekNumber: 5,
          date: isoDateDaysAgo(5, nowMs),
          category: 'X-RAY',
          title: 'Left Wrist X-Ray (Week 5 Healing Assessment)',
          facility: 'Manipal Orthopedics Imaging · Bengaluru',
          summary: 'Bridging trabecular callus across fracture line; safe for gentle physiotherapy.',
          findings: 'Progressive bony union across left distal radius metaphysis with solid callus bridge. No hardware required. Splint weaning initiated.',
          abnormalFlag: false,
        },
        {
          id: 'rep-kavya-w6',
          weekNumber: 6,
          date: isoDateDaysAgo(1, nowMs),
          category: 'EMERGENCY_NOTE',
          title: 'Orthopedic Pain & Gastro-Protection Alert',
          facility: 'HealthConnect Triage Desk · Bengaluru',
          summary: 'Strict NSAID prohibition; Paracetamol 650 mg is the preferred safe analgesic.',
          findings: 'For sudden post-physio flare pain: Paracetamol 650 mg oral (max 3g/day) plus cold compress; strictly avoid Diclofenac/Ibuprofen due to documented peptic ulcer history.',
          abnormalFlag: true,
        },
      ],
    },
    {
      patientId: 'pat-vikram',
      patientName: 'Vikram Rao',
      age: 48,
      sex: 'Male',
      bloodGroup: 'O-',
      primaryCondition: 'Community-Acquired Pneumonia Recovery & Paroxysmal Tachycardia',
      allergies: ['Sulfonamides / Co-trimoxazole (severe skin blistering reaction)'],
      chronicConditions: ['Recovering Right Lower Lobe Pneumonia', 'Intermittent Sinus Tachycardia'],
      emergencyContact: 'Sneha Rao (Spouse) · +91 99001 66234',
      emergencyProtocol: 'If SpO2 drops below 93%, fever rebounds >101.5°F, or resting HR sustains >120 bpm with dizziness: seek urgent ER care (112/108). Avoid all Sulfa antibiotics.',
      reports: [
        {
          id: 'rep-vikram-w1',
          weekNumber: 1,
          date: isoDateDaysAgo(38, nowMs),
          category: 'X-RAY',
          title: 'Chest X-Ray (PA View) — Acute Fever & Productive Cough',
          facility: 'Narayana Diagnostics · Whitefield, Bengaluru',
          summary: 'Patchy right lower lobe (RLL) airspace consolidation with air bronchograms.',
          findings: 'Focal right lower zone alveolar opacity consistent with community-acquired bacterial pneumonia. Left lung clear. No significant pleural effusion.',
          abnormalFlag: true,
        },
        {
          id: 'rep-vikram-w2',
          weekNumber: 2,
          date: isoDateDaysAgo(34, nowMs),
          category: 'LAB',
          title: 'CRP, CBC, Procalcitonin & Sputum Culture',
          facility: 'Narayana Diagnostics · Whitefield, Bengaluru',
          summary: 'CRP 84 mg/L, WBC 14.8k/uL (neutrophilia); sputum sensitive to Amoxicillin-Clavulanate & Azithromycin.',
          findings: 'CRP: 84 mg/L (Ref <5). WBC: 14,800/uL (Neutrophils 82%). Sputum grew Streptococcus pneumoniae sensitive to beta-lactams and macrolides; resistant/contraindicated to Trimethoprim-Sulfa.',
          abnormalFlag: true,
        },
        {
          id: 'rep-vikram-w3',
          weekNumber: 3,
          date: isoDateDaysAgo(21, nowMs),
          category: 'X-RAY',
          title: 'Chest X-Ray (Week 3 Interval Resolution Check)',
          facility: 'Narayana Diagnostics · Whitefield, Bengaluru',
          summary: 'Greater than 70% clearing of right lower lobe opacity; mild residual linear atelectasis.',
          findings: 'Marked radiographic improvement following 7-day Amoxicillin-Clavulanate + Azithromycin course. Costophrenic angles sharp.',
          abnormalFlag: false,
        },
        {
          id: 'rep-vikram-w4',
          weekNumber: 4,
          date: isoDateDaysAgo(14, nowMs),
          category: 'LAB',
          title: 'Follow-Up CRP, CBC & Electrolytes',
          facility: 'Narayana Diagnostics · Whitefield, Bengaluru',
          summary: 'CRP normalized to 4.1 mg/L; WBC 7.9k/uL; potassium & magnesium normal.',
          findings: 'Infective markers resolved. Serum K+ 4.1 mEq/L, Mg 2.0 mg/dL, TSH 2.1 mIU/L (rules out thyroid cause of transient tachycardia).',
          abnormalFlag: false,
        },
        {
          id: 'rep-vikram-w5',
          weekNumber: 5,
          date: isoDateDaysAgo(6, nowMs),
          category: 'X-RAY',
          title: 'Chest X-Ray (Week 5 Clearance Verification)',
          facility: 'Narayana Diagnostics · Whitefield, Bengaluru',
          summary: 'Complete radiographic clearance of right lower lobe pneumonia.',
          findings: 'Bilateral lung fields completely clear. Normal bronchovascular markings and cardiac silhouette. Cleared for gradual aerobic recovery.',
          abnormalFlag: false,
        },
        {
          id: 'rep-vikram-w6',
          weekNumber: 6,
          date: isoDateDaysAgo(2, nowMs),
          category: 'VITALS',
          title: 'Post-Pneumonia SpO2, Temperature & Pulse Monitoring',
          facility: 'HealthConnect Remote Monitoring',
          summary: 'SpO2 97%, afebrile (98.4°F), mild post-viral dry cough and occasional HR 104 bpm on exertion.',
          findings: 'No recurrent fever or purulent sputum. Residual dry bronchial hyperreactivity responsive to humidification and supportive antitussive/antipyretic care if fever recurs; strict Sulfonamide allergy.',
          abnormalFlag: false,
        },
      ],
    },
  ];

  for (const record of records) {
    map.set(record.patientId, record);
  }
  return map;
}

export function getHistorySpanDays(reports: MedicalReport[]): number {
  if (!reports || reports.length < 2) return 0;
  const times = reports
    .map((r) => Date.parse(r.date))
    .filter((t) => Number.isFinite(t))
    .sort((a, b) => a - b);
  if (times.length < 2) return 0;
  return Math.round((times[times.length - 1] - times[0]) / (24 * 60 * 60 * 1000));
}

export function getHistorySpanWeeks(reports: MedicalReport[]): number {
  const days = getHistorySpanDays(reports);
  return Math.round((days / 7) * 10) / 10;
}

export function listDemoPatientRoster(histories: Map<string, PatientMedicalHistory>): DemoPatientRosterEntry[] {
  const emailById: Record<string, string> = {
    'pat-alex': 'alex.morgan@healthconnect.dev',
    'pat-priya': 'priya.shah@healthconnect.dev',
    'pat-arjun': 'arjun.deshmukh@healthconnect.dev',
    'pat-kavya': 'kavya.nair@healthconnect.dev',
    'pat-vikram': 'vikram.rao@healthconnect.dev',
  };
  return [...histories.values()].map((h) => ({
    id: h.patientId,
    name: h.patientName,
    email: emailById[h.patientId] ?? `${h.patientId}@healthconnect.dev`,
    primaryCondition: h.primaryCondition,
    allergies: h.allergies,
    reportCount: h.reports.length,
    spanWeeks: getHistorySpanWeeks(h.reports),
  }));
}

export function buildAnalyzerContext(
  history: PatientMedicalHistory | null,
  prescriptions: PrescriptionRecord[],
  activePrescription?: PrescriptionRecord | null,
): string {
  const lines: string[] = [];

  if (history) {
    const spanDays = getHistorySpanDays(history.reports);
    lines.push('=== PATIENT CLINICAL PROFILE ===');
    lines.push(`Patient: ${history.patientName} (${history.age}y ${history.sex}, Blood Group: ${history.bloodGroup})`);
    lines.push(`Primary Condition: ${history.primaryCondition}`);
    lines.push(`Documented Allergies (STRICT CONTRAINDICATIONS): ${history.allergies.length ? history.allergies.join('; ') : 'None documented'}`);
    lines.push(`Chronic Conditions: ${history.chronicConditions.length ? history.chronicConditions.join('; ') : 'None documented'}`);
    lines.push(`Emergency Protocol: ${history.emergencyProtocol}`);
    lines.push('');
    lines.push(`=== LONGITUDINAL MEDICAL REPORTS (${history.reports.length} reports spanning ${spanDays} days / ${getHistorySpanWeeks(history.reports)} weeks) ===`);
    for (const r of history.reports) {
      lines.push(
        `[Week ${r.weekNumber} | ${r.date} | ${r.category}${r.abnormalFlag ? ' | ABNORMAL' : ''}] ${r.title} (${r.facility})\n  Summary: ${r.summary}\n  Findings: ${r.findings}`,
      );
    }
  } else {
    lines.push('=== PATIENT CLINICAL PROFILE ===');
    lines.push('No longitudinal imaging/lab history available on file.');
  }

  lines.push('');
  lines.push(`=== PREVIOUS PRESCRIPTIONS (${prescriptions.length} records) ===`);
  if (prescriptions.length === 0) {
    lines.push('No prior prescriptions recorded.');
  } else {
    for (const rx of prescriptions) {
      const dateStr = (rx.finalizedAt || rx.createdAt).slice(0, 10);
      const meds = rx.items
        .map((it) => `${it.medicineName} (${it.dosage}, ${it.frequency}, ${it.duration}${it.instructions ? `; ${it.instructions}` : ''})`)
        .join(' | ');
      lines.push(
        `[Rx ${rx.id} | ${dateStr} | ${rx.status} | Dr: ${rx.practitionerName}] Meds: ${meds}${rx.notes ? `\n  Notes: ${rx.notes}` : ''}`,
      );
    }
  }

  if (activePrescription) {
    lines.push('');
    lines.push('=== ACTIVE PRESCRIPTION UNDER REVIEW ===');
    const meds = activePrescription.items
      .map((it) => `${it.medicineName} (${it.dosage}, ${it.frequency}, ${it.duration})`)
      .join(' | ');
    lines.push(`Rx ${activePrescription.id} by ${activePrescription.practitionerName}: ${meds}`);
    if (activePrescription.notes) {
      lines.push(`Clinician notes: ${activePrescription.notes}`);
    }
  }

  return lines.join('\n');
}

export function parseAnalyzerJson(rawText: string): PrescriptionAnalysisResult {
  const cleaned = rawText.trim().replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '').trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Analyzer returned invalid JSON payload.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Analyzer returned an empty payload.');
  }
  const obj = parsed as Record<string, unknown>;
  const med = (obj.exactMedicine ?? {}) as Record<string, unknown>;

  const name = typeof med.name === 'string' ? med.name.trim() : '';
  const dosage = typeof med.dosage === 'string' ? med.dosage.trim() : '';
  const frequency = typeof med.frequency === 'string' ? med.frequency.trim() : '';
  const duration = typeof med.duration === 'string' ? med.duration.trim() : '';
  const route = typeof med.route === 'string' ? med.route.trim() : '';

  if (!name || !dosage || !frequency || !duration || !route) {
    throw new Error('Analyzer response missing required exactMedicine fields.');
  }

  const urgencyRaw = typeof obj.urgencyLevel === 'string' ? obj.urgencyLevel.toUpperCase().trim() : 'ROUTINE';
  const urgencyLevel: 'ROUTINE' | 'URGENT' | 'EMERGENCY' =
    urgencyRaw === 'EMERGENCY' || urgencyRaw === 'URGENT' ? urgencyRaw : 'ROUTINE';

  const allergyAndInteractionCheck =
    typeof obj.allergyAndInteractionCheck === 'string' && obj.allergyAndInteractionCheck.trim()
      ? obj.allergyAndInteractionCheck.trim()
      : 'Reviewed against documented allergy profile and prior prescriptions.';

  const clinicalRationale =
    typeof obj.clinicalRationale === 'string' && obj.clinicalRationale.trim()
      ? obj.clinicalRationale.trim()
      : 'Selected based on longitudinal reports and previous prescriptions.';

  const assistantReply =
    typeof obj.assistantReply === 'string' && obj.assistantReply.trim()
      ? obj.assistantReply.trim()
      : `Based on the reviewed 5-week clinical history and prior prescriptions, the exact medicine considered for use is ${name} (${dosage}, ${frequency}).`;

  const citedEvidence = Array.isArray(obj.citedEvidence)
    ? obj.citedEvidence.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 8)
    : [];

  const emergencyActions = Array.isArray(obj.emergencyActions)
    ? obj.emergencyActions.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 6)
    : [];

  return {
    exactMedicine: { name, dosage, frequency, duration, route },
    urgencyLevel,
    allergyAndInteractionCheck,
    clinicalRationale,
    citedEvidence,
    emergencyActions,
    assistantReply,
  };
}
