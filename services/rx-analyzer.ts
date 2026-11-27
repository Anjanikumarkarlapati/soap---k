import { GoogleGenAI, Type } from '@google/genai';
import { ApiException } from './common.ts';
import {
  buildAnalyzerContext,
  parseAnalyzerJson,
  type PatientMedicalHistory,
  type PrescriptionAnalysisResult,
} from './medical-history.ts';
import type { PrescriptionRecord } from './prescription-service.ts';

export interface AnalyzerChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AnalyzePrescriptionInput {
  message: string;
  emergencyMode: boolean;
  history: PatientMedicalHistory | null;
  prescriptions: PrescriptionRecord[];
  activePrescription?: PrescriptionRecord | null;
  conversation?: AnalyzerChatTurn[];
}

const SYSTEM_INSTRUCTION = `You are HealthConnect Clinical Prescription Analyzer, a professional medical decision-support assistant embedded inside a hospital digital prescription platform in India.

Your mandate:
1. Carefully analyze ALL provided longitudinal patient records: X-ray reports, laboratory panels, home vitals, emergency protocols, documented allergies, and previous prescriptions spanning 5+ weeks.
2. Identify the SINGLE, EXACT medicine considered for use for the patient's current query or emergency scenario. Output ONE exact generic/clinical medicine name (never a vague list of alternatives in exactMedicine.name) along with precise dosage, frequency, duration, and route.
3. Strictly enforce allergy and contraindication safety: NEVER recommend any medication or drug class listed in the patient's Documented Allergies (for example, never NSAIDs for a patient with NSAID/peptic ulcer allergy, never Penicillin for a Penicillin-allergic patient, never Beta-blockers/Aspirin for an asthma patient with those allergies, never Sulfonamides for Sulfa allergy).
4. Ground your clinicalRationale and citedEvidence explicitly in specific dated X-ray reports, lab results, and prior prescription records from the patient's 5+ week timeline.
5. For URGENT or EMERGENCY scenarios, include clear immediate emergencyActions (including India emergency ambulance numbers 112 / 108 and physician sign-off verification).
6. Keep assistantReply concise, calm, authoritative, and directly actionable (2–4 sentences) stating the exact medicine considered for use and why it fits the patient's longitudinal record.`;

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    exactMedicine: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Single exact medicine name considered for use (e.g., Salbutamol Sulfate MDI or Paracetamol)' },
        dosage: { type: Type.STRING, description: 'Exact dose per administration (e.g., 100 mcg (2 puffs) or 650 mg)' },
        frequency: { type: Type.STRING, description: 'Exact administration frequency (e.g., Every 6 hours as needed)' },
        duration: { type: Type.STRING, description: 'Treatment duration (e.g., 5 days or Immediate rescue dose)' },
        route: { type: Type.STRING, description: 'Route of administration (e.g., Oral, Inhalation via spacer, Topical)' },
      },
      required: ['name', 'dosage', 'frequency', 'duration', 'route'],
    },
    urgencyLevel: {
      type: Type.STRING,
      description: 'One of ROUTINE, URGENT, or EMERGENCY',
    },
    allergyAndInteractionCheck: {
      type: Type.STRING,
      description: 'Explicit verification confirming the recommended medicine is safe against the patient allergies and active prescriptions.',
    },
    clinicalRationale: {
      type: Type.STRING,
      description: 'Concise synthesis explaining why this exact medicine is considered based on the X-ray findings, 5-week report progression, and prior prescriptions.',
    },
    citedEvidence: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Specific dated X-ray reports, labs, and prior prescription IDs/medicines cited from the patient history.',
    },
    emergencyActions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Actionable safety and emergency escalation steps (include 112 / 108 India emergency guidance when urgent/emergency).',
    },
    assistantReply: {
      type: Type.STRING,
      description: 'Conversational clinical response for the chatbot thread naming the exact medicine considered and summarizing the key evidence.',
    },
  },
  required: [
    'exactMedicine',
    'urgencyLevel',
    'allergyAndInteractionCheck',
    'clinicalRationale',
    'citedEvidence',
    'emergencyActions',
    'assistantReply',
  ],
};

function getApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'YOUR_GEMINI_API_KEY' || key === 'undefined') {
    return null;
  }
  return key;
}

export async function analyzePrescriptionWithGemini(
  input: AnalyzePrescriptionInput,
): Promise<PrescriptionAnalysisResult & { model: string }> {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw new ApiException(
      503,
      'Live AI Prescription Analyzer requires GEMINI_API_KEY. Configure it in Settings > Secrets and restart the server.',
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const clinicalContext = buildAnalyzerContext(
    input.history,
    input.prescriptions,
    input.activePrescription,
  );

  const conversationSnippet =
    input.conversation && input.conversation.length > 0
      ? `\n=== PRIOR CHATBOT CONVERSATION ===\n${input.conversation
          .slice(-8)
          .map((t) => `${t.role === 'user' ? 'Clinician/Patient' : 'Analyzer'}: ${t.text}`)
          .join('\n')}`
      : '';

  const prompt = `${clinicalContext}${conversationSnippet}

=== CURRENT QUERY ===
Emergency Scenario Mode: ${input.emergencyMode ? 'ACTIVE (prioritize immediate emergency-safe exact medicine selection and rapid triage actions)' : 'Standard clinical review'}
User Request: ${input.message}

Respond strictly as JSON matching the schema with ONE exact medicine considered for use.`;

  const model = 'gemini-4-hydrogen';

  try {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
      },
    });

    const rawText = response.text;
    if (!rawText || !rawText.trim()) {
      throw new ApiException(503, 'The AI prescription analyzer returned an empty response. Please try again.');
    }

    const parsed = parseAnalyzerJson(rawText);
    return { ...parsed, model };
  } catch (err) {
    if (err instanceof ApiException) throw err;

    const errStatus = (err as { status?: number })?.status;
    const errMsg = err instanceof Error ? err.message : String(err);
    console.error('[rx-analyzer] Gemini API error:', errStatus ?? 'unknown', errMsg.slice(0, 240));

    if (errStatus === 429) {
      throw new ApiException(429, 'AI prescription analysis rate limit reached. Please wait a moment and try again.');
    }
    if (errStatus === 401 || errStatus === 403 || /api key/i.test(errMsg)) {
      throw new ApiException(
        503,
        'AI prescription analysis could not authenticate with Gemini. Verify GEMINI_API_KEY in Settings > Secrets.',
      );
    }
    throw new ApiException(
      503,
      'AI prescription analysis is temporarily unavailable. Please verify your connection or Gemini API configuration and retry.',
    );
  }
}
