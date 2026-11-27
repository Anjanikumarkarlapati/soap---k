import crypto from 'node:crypto';
import express from 'express';
import {
  ApiException,
  Audit,
  type AuthedRequest,
  type AuthUser,
  JwtService,
  correlationMiddleware,
  createJwtAuthMiddleware,
  errorHandler,
  requireRoles,
} from './common.ts';
import type { DiscoveryClient } from './eureka.ts';
import { getHistorySpanWeeks, type PatientMedicalHistory } from './medical-history.ts';
import { analyzePrescriptionWithGemini, type AnalyzerChatTurn } from './rx-analyzer.ts';

export type PrescriptionStatus = 'DRAFT' | 'FINALIZED';

export interface PrescriptionItem {
  medicineName: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string | null;
}

export interface PrescriptionRecord {
  id: string;
  appointmentId: string;
  patientId: string;
  patientName: string;
  practitionerId: string;
  practitionerName: string;
  status: PrescriptionStatus;
  notes: string | null;
  items: PrescriptionItem[];
  createdAt: string;
  updatedAt: string;
  finalizedAt: string | null;
}

export interface PrescriptionStore {
  prescriptions: Map<string, PrescriptionRecord>;
  byAppointmentId: Map<string, string>;
}

export function createPrescriptionStore(): PrescriptionStore {
  return {
    prescriptions: new Map(),
    byAppointmentId: new Map(),
  };
}

interface RemoteAppointment {
  id: string;
  patientId: string;
  patientName: string;
  practitionerId: string;
  status: string;
}

const ELIGIBLE_STATUSES = new Set(['IN_PROGRESS', 'COMPLETED']);

function validateItems(rawItems: unknown): PrescriptionItem[] {
  if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 30) {
    throw ApiException.badRequest('items: at least one medication (up to 30) is required');
  }
  return rawItems.map((raw) => {
    const item = (raw ?? {}) as Record<string, unknown>;
    const medicineName = typeof item.medicineName === 'string' ? item.medicineName.trim() : '';
    const dosage = typeof item.dosage === 'string' ? item.dosage.trim() : '';
    const frequency = typeof item.frequency === 'string' ? item.frequency.trim() : '';
    const duration = typeof item.duration === 'string' ? item.duration.trim() : '';
    const instructions = item.instructions == null ? null : String(item.instructions);
    if (!medicineName || medicineName.length > 120) throw ApiException.badRequest('medicineName: is required');
    if (!dosage || dosage.length > 80) throw ApiException.badRequest('dosage: is required');
    if (!frequency || frequency.length > 80) throw ApiException.badRequest('frequency: is required');
    if (!duration || duration.length > 80) throw ApiException.badRequest('duration: is required');
    if (instructions && instructions.length > 500) throw ApiException.badRequest('instructions: must be at most 500 characters');
    return { medicineName, dosage, frequency, duration, instructions };
  });
}

export function createPrescriptionServiceApp(
  store: PrescriptionStore,
  jwtService: JwtService,
  discovery: DiscoveryClient,
  instanceId = 'prescription-service-1',
) {
  const app = express();
  app.use(express.json());
  app.use(correlationMiddleware);

  const auth = createJwtAuthMiddleware(jwtService);

  app.get('/actuator/health', (_req, res) => {
    res.json({ status: 'UP', service: 'PRESCRIPTION-SERVICE', instanceId });
  });

  const visible = (user: AuthUser, p: PrescriptionRecord, cid?: string): PrescriptionRecord => {
    const ok =
      user.role === 'ADMIN' ||
      user.id === p.practitionerId ||
      (user.id === p.patientId && p.status === 'FINALIZED');
    if (!ok) {
      if (user.id === p.patientId) throw ApiException.notFound('Prescription');
      throw ApiException.forbidden();
    }
    Audit.record(user, 'READ', 'prescription', p.id, cid);
    return p;
  };

  const authored = (practitioner: AuthUser, id: string): PrescriptionRecord => {
    const p = store.prescriptions.get(id);
    if (!p) throw ApiException.notFound('Prescription');
    if (p.practitionerId !== practitioner.id) throw ApiException.forbidden();
    return p;
  };

  app.post('/api/prescriptions', auth, requireRoles('PRACTITIONER'), async (req: AuthedRequest, res, next) => {
    try {
      const practitioner = req.user!;
      const { appointmentId, notes, items } = req.body ?? {};
      if (typeof appointmentId !== 'string' || !appointmentId.trim()) {
        throw ApiException.badRequest('appointmentId: is required');
      }
      if (notes != null && (typeof notes !== 'string' || notes.length > 2000)) {
        throw ApiException.badRequest('notes: must be at most 2000 characters');
      }
      const validatedItems = validateItems(items);

      const appt = await discovery.callJson<RemoteAppointment>(
        'APPOINTMENT-SERVICE',
        `/api/appointments/${encodeURIComponent(appointmentId)}`,
        { authHeader: req.rawAuthHeader, correlationId: req.correlationId },
      );
      if (!appt || appt.practitionerId !== practitioner.id) {
        throw ApiException.forbidden();
      }
      if (!ELIGIBLE_STATUSES.has(appt.status)) {
        throw ApiException.invalidState(
          'Prescriptions can only be created for an active or completed consultation.',
        );
      }
      if (store.byAppointmentId.has(appt.id)) {
        throw ApiException.conflict('A prescription already exists for this consultation.');
      }

      const now = new Date().toISOString();
      const rx: PrescriptionRecord = {
        id: crypto.randomUUID(),
        appointmentId: appt.id,
        patientId: appt.patientId,
        patientName: appt.patientName,
        practitionerId: practitioner.id,
        practitionerName: practitioner.name,
        status: 'DRAFT',
        notes: notes ? String(notes) : null,
        items: validatedItems,
        createdAt: now,
        updatedAt: now,
        finalizedAt: null,
      };
      store.prescriptions.set(rx.id, rx);
      store.byAppointmentId.set(appt.id, rx.id);
      Audit.record(practitioner, 'CREATE', 'prescription', rx.id, req.correlationId);
      res.status(201).json(rx);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/prescriptions/me', auth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const all = [...store.prescriptions.values()];
    if (user.role === 'PATIENT') {
      res.json(
        all
          .filter((p) => p.patientId === user.id && p.status === 'FINALIZED')
          .sort((a, b) => new Date(b.finalizedAt || 0).getTime() - new Date(a.finalizedAt || 0).getTime()),
      );
      return;
    }
    if (user.role === 'PRACTITIONER') {
      res.json(
        all
          .filter((p) => p.practitionerId === user.id)
          .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
      );
      return;
    }
    res.json(all);
  });

  app.post('/api/prescriptions/analyze', auth, async (req: AuthedRequest, res, next) => {
    try {
      const user = req.user!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!message || message.length > 1000) {
        throw ApiException.badRequest('message: enter a clinical question between 1 and 1000 characters');
      }

      const emergencyMode = body.emergencyMode === true;
      const requestedPatientId = typeof body.patientId === 'string' && body.patientId.trim() ? body.patientId.trim() : null;
      const prescriptionId = typeof body.prescriptionId === 'string' && body.prescriptionId.trim() ? body.prescriptionId.trim() : null;

      let activePrescription: PrescriptionRecord | null = null;
      if (prescriptionId) {
        const found = store.prescriptions.get(prescriptionId);
        if (!found) throw ApiException.notFound('Prescription');
        activePrescription = visible(user, found, req.correlationId);
      }

      let targetPatientId: string;
      if (user.role === 'PATIENT') {
        if (requestedPatientId && requestedPatientId !== user.id) {
          throw ApiException.forbidden('Patients may only analyze their own clinical history.');
        }
        targetPatientId = user.id;
      } else {
        targetPatientId = requestedPatientId ?? activePrescription?.patientId ?? 'pat-alex';
      }

      let conversation: AnalyzerChatTurn[] = [];
      if (Array.isArray(body.conversation)) {
        if (body.conversation.length > 12) {
          throw ApiException.badRequest('conversation: at most 12 previous turns are allowed');
        }
        conversation = body.conversation
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((item) => ({
            role: (item.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
            text: typeof item.text === 'string' ? item.text.trim().slice(0, 1000) : '',
          }))
          .filter((t) => t.text.length > 0);
      }

      // Fetch longitudinal 5-week medical history (X-rays, labs, vitals, allergies, emergency protocol)
      // from PATIENT-SERVICE via Eureka service discovery using caller JWT.
      const historyPath =
        user.role === 'PATIENT'
          ? '/api/patients/me/medical-history'
          : `/api/patients/${encodeURIComponent(targetPatientId)}/medical-history`;

      let history: PatientMedicalHistory | null = null;
      try {
        history = await discovery.callJson<PatientMedicalHistory>('PATIENT-SERVICE', historyPath, {
          authHeader: req.rawAuthHeader,
          correlationId: req.correlationId,
        });
      } catch (err) {
        if (err instanceof ApiException && err.status === 403) throw err;
        history = null;
      }

      const patientPrescriptions = [...store.prescriptions.values()]
        .filter((p) => {
          if (p.patientId !== targetPatientId) return false;
          if (user.role === 'PATIENT') return p.status === 'FINALIZED';
          return true;
        })
        .sort((a, b) => new Date(b.finalizedAt || b.updatedAt).getTime() - new Date(a.finalizedAt || a.updatedAt).getTime());

      const analysis = await analyzePrescriptionWithGemini({
        message,
        emergencyMode,
        history,
        prescriptions: patientPrescriptions,
        activePrescription,
        conversation,
      });

      Audit.record(user, 'ANALYZE', 'prescription', targetPatientId, req.correlationId);

      res.json({
        patientId: targetPatientId,
        patientName: history?.patientName ?? activePrescription?.patientName ?? user.name,
        analyzedReportCount: history?.reports.length ?? 0,
        historySpanWeeks: history ? getHistorySpanWeeks(history.reports) : 0,
        analyzedPrescriptionCount: patientPrescriptions.length,
        emergencyMode,
        ...analysis,
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/prescriptions/:id', auth, (req: AuthedRequest, res, next) => {
    try {
      const p = store.prescriptions.get(String(req.params.id));
      if (!p) throw ApiException.notFound('Prescription');
      res.json(visible(req.user!, p, req.correlationId));
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/prescriptions/:id', auth, requireRoles('PRACTITIONER'), (req: AuthedRequest, res, next) => {
    try {
      const practitioner = req.user!;
      const p = authored(practitioner, String(req.params.id));
      if (p.status !== 'DRAFT') {
        throw ApiException.invalidState('Finalized prescriptions cannot be edited.');
      }
      const { notes, items } = req.body ?? {};
      if (notes != null && (typeof notes !== 'string' || notes.length > 2000)) {
        throw ApiException.badRequest('notes: must be at most 2000 characters');
      }
      p.notes = notes ? String(notes) : null;
      p.items = validateItems(items);
      p.updatedAt = new Date().toISOString();
      Audit.record(practitioner, 'UPDATE', 'prescription', p.id, req.correlationId);
      res.json(p);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/prescriptions/:id/finalize', auth, requireRoles('PRACTITIONER'), (req: AuthedRequest, res, next) => {
    try {
      const practitioner = req.user!;
      const p = authored(practitioner, String(req.params.id));
      if (p.status !== 'DRAFT') {
        throw ApiException.invalidState('This prescription is already finalized.');
      }
      const now = new Date().toISOString();
      p.status = 'FINALIZED';
      p.finalizedAt = now;
      p.updatedAt = now;
      Audit.record(practitioner, 'FINALIZE', 'prescription', p.id, req.correlationId);
      res.json(p);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/appointments/:appointmentId/prescription', auth, (req: AuthedRequest, res, next) => {
    try {
      const rxId = store.byAppointmentId.get(String(req.params.appointmentId));
      const p = rxId ? store.prescriptions.get(rxId) : undefined;
      if (!p) throw ApiException.notFound('Prescription');
      res.json(visible(req.user!, p, req.correlationId));
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/prescriptions', auth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const all = [...store.prescriptions.values()];
    if (user.role === 'PATIENT') {
      res.json(all.filter((p) => p.patientId === user.id && p.status === 'FINALIZED'));
      return;
    }
    if (user.role === 'PRACTITIONER') {
      res.json(all.filter((p) => p.practitionerId === user.id));
      return;
    }
    Audit.record(user, 'LIST', 'prescription', '*', req.correlationId);
    res.json(all);
  });

  app.delete('/api/prescriptions/:id', auth, requireRoles('PRACTITIONER', 'ADMIN'), (req: AuthedRequest, res, next) => {
    try {
      const user = req.user!;
      const id = String(req.params.id);
      const p = store.prescriptions.get(id);
      if (!p) throw ApiException.notFound('Prescription');
      if (user.role !== 'ADMIN' && p.practitionerId !== user.id) {
        throw ApiException.forbidden();
      }
      if (p.status !== 'DRAFT') {
        throw ApiException.invalidState('Finalized prescriptions are immutable and cannot be deleted.');
      }
      store.prescriptions.delete(id);
      store.byAppointmentId.delete(p.appointmentId);
      Audit.record(user, 'DELETE', 'prescription', id, req.correlationId);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  app.use(errorHandler);
  return app;
}
