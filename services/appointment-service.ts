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

export type AppointmentStatus = 'PENDING' | 'CONFIRMED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'FAILED';

export interface AppointmentRecord {
  id: string;
  patientId: string;
  patientName: string;
  practitionerId: string;
  practitionerName: string;
  specialty: string;
  slotId: string;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  rescheduled: boolean;
  roomId: string;
  reason: string | null;
  summary: string | null;
  cancelReason: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
}

export interface AppointmentStore {
  appointments: Map<string, AppointmentRecord>;
  slotKeys: Map<string, string>; // practitionerId|startMs -> appointmentId
  patientKeys: Map<string, string>; // patientId|startMs -> appointmentId
  idempotencyKeys: Map<string, string>; // patientId|idempotencyKey -> appointmentId
}

export function createAppointmentStore(): AppointmentStore {
  return {
    appointments: new Map(),
    slotKeys: new Map(),
    patientKeys: new Map(),
    idempotencyKeys: new Map(),
  };
}

export function canMoveTo(current: AppointmentStatus, next: AppointmentStatus): boolean {
  switch (current) {
    case 'PENDING':
      return next === 'CONFIRMED' || next === 'CANCELLED' || next === 'FAILED';
    case 'CONFIRMED':
      return next === 'IN_PROGRESS' || next === 'CANCELLED';
    case 'IN_PROGRESS':
      return next === 'COMPLETED';
    case 'COMPLETED':
    case 'CANCELLED':
    case 'FAILED':
      return false;
  }
}

interface RemotePractitioner {
  id: string;
  name: string;
  specialty: string;
  status: string;
}

interface RemoteSlot {
  id: string;
  startTime: string;
  endTime: string;
}

const SLOT_TAKEN = 'This time is no longer available. Please choose another slot.';

export function createAppointmentServiceApp(
  store: AppointmentStore,
  jwtService: JwtService,
  discovery: DiscoveryClient,
  options: { cancelCutoffMs?: number; joinWindowMs?: number; instanceId?: string } = {},
) {
  const cancelCutoffMs = options.cancelCutoffMs ?? Number(process.env.CANCEL_CUTOFF_MINUTES || 120) * 60_000;
  const joinWindowMs = options.joinWindowMs ?? Number(process.env.JOIN_WINDOW_MINUTES || 30) * 60_000;
  const instanceId = options.instanceId ?? 'appointment-service-1';

  const app = express();
  app.use(express.json());
  app.use(correlationMiddleware);

  const auth = createJwtAuthMiddleware(jwtService);

  app.get('/actuator/health', (_req, res) => {
    res.json({ status: 'UP', service: 'APPOINTMENT-SERVICE', instanceId });
  });

  const makeSlotKey = (practitionerId: string, startTime: string) =>
    `${practitionerId}|${new Date(startTime).getTime()}`;

  const makePatientKey = (patientId: string, startTime: string) =>
    `${patientId}|${new Date(startTime).getTime()}`;

  const patientHasOverlap = (patientId: string, startIso: string, endIso: string, excludeId = ''): boolean => {
    const startMs = new Date(startIso).getTime();
    const endMs = new Date(endIso).getTime();
    for (const a of store.appointments.values()) {
      if (a.patientId !== patientId || a.id === excludeId) continue;
      if (a.status !== 'PENDING' && a.status !== 'CONFIRMED' && a.status !== 'IN_PROGRESS') continue;
      const aStart = new Date(a.startTime).getTime();
      const aEnd = new Date(a.endTime).getTime();
      if (aStart < endMs && aEnd > startMs) return true;
    }
    return false;
  };

  const fetchOpenSlot = async (
    practitionerId: string,
    slotId: string,
    req: AuthedRequest,
  ): Promise<RemoteSlot> => {
    const slots = await discovery.callJson<RemoteSlot[]>(
      'PRACTITIONER-SERVICE',
      `/api/practitioners/${encodeURIComponent(practitionerId)}/availability`,
      { authHeader: req.rawAuthHeader, correlationId: req.correlationId },
    );
    const slot = slots.find((s) => s.id === slotId);
    if (!slot || new Date(slot.startTime).getTime() <= Date.now()) {
      throw ApiException.conflict(SLOT_TAKEN);
    }
    return slot;
  };

  const accessible = (user: AuthUser, id: string): AppointmentRecord => {
    const a = store.appointments.get(id);
    if (!a) throw ApiException.notFound('Appointment');
    if (user.role === 'ADMIN' || user.id === a.patientId || user.id === a.practitionerId) return a;
    throw ApiException.forbidden();
  };

  const participant = (user: AuthUser, id: string): AppointmentRecord => {
    const a = store.appointments.get(id);
    if (!a) throw ApiException.notFound('Appointment');
    if (user.id === a.patientId || user.id === a.practitionerId) return a;
    throw ApiException.forbidden();
  };

  const requireTransition = (a: AppointmentRecord, next: AppointmentStatus) => {
    if (!canMoveTo(a.status, next)) {
      throw ApiException.invalidState(`Cannot change an appointment from ${a.status} to ${next}.`);
    }
  };

  const mine = (user: AuthUser): AppointmentRecord[] => {
    const all = [...store.appointments.values()];
    const filtered =
      user.role === 'PATIENT'
        ? all.filter((a) => a.patientId === user.id)
        : user.role === 'PRACTITIONER'
          ? all.filter((a) => a.practitionerId === user.id)
          : all;
    return filtered.sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());
  };

  app.post('/api/appointments', auth, requireRoles('PATIENT'), async (req: AuthedRequest, res, next) => {
    try {
      const patient = req.user!;
      const { practitionerId, slotId, reason } = req.body ?? {};
      if (typeof practitionerId !== 'string' || !practitionerId.trim()) {
        throw ApiException.badRequest('practitionerId: is required');
      }
      if (typeof slotId !== 'string' || !slotId.trim()) {
        throw ApiException.badRequest('slotId: is required');
      }
      if (reason != null && (typeof reason !== 'string' || reason.length > 500)) {
        throw ApiException.badRequest('reason: must be at most 500 characters');
      }

      const rawIdem = req.header('Idempotency-Key');
      let idempotencyKey: string | null = null;
      if (rawIdem !== undefined) {
        if (!rawIdem.trim() || rawIdem.length > 100) {
          throw ApiException.badRequest('Idempotency-Key must be 1-100 characters');
        }
        idempotencyKey = rawIdem;
        const existingId = store.idempotencyKeys.get(`${patient.id}|${idempotencyKey}`);
        if (existingId && store.appointments.has(existingId)) {
          res.status(201).json(store.appointments.get(existingId));
          return;
        }
      }

      const practitioner = await discovery.callJson<RemotePractitioner>(
        'PRACTITIONER-SERVICE',
        `/api/practitioners/${encodeURIComponent(practitionerId)}`,
        { authHeader: req.rawAuthHeader, correlationId: req.correlationId },
      );
      if (!practitioner || practitioner.status !== 'ACTIVE') {
        throw ApiException.conflict('This practitioner is not accepting appointments.');
      }

      const slot = await fetchOpenSlot(practitionerId, slotId, req);

      // Synchronous atomic critical section: no await below this point ensures zero double-bookings
      // even under 24+ concurrent requests.
      if (idempotencyKey) {
        const replayId = store.idempotencyKeys.get(`${patient.id}|${idempotencyKey}`);
        if (replayId && store.appointments.has(replayId)) {
          res.status(201).json(store.appointments.get(replayId));
          return;
        }
      }

      const sKey = makeSlotKey(practitioner.id, slot.startTime);
      const pKey = makePatientKey(patient.id, slot.startTime);
      if (store.slotKeys.has(sKey)) {
        throw ApiException.conflict(SLOT_TAKEN);
      }
      if (store.patientKeys.has(pKey) || patientHasOverlap(patient.id, slot.startTime, slot.endTime)) {
        throw ApiException.conflict('You already have an appointment at this time.');
      }

      const appt: AppointmentRecord = {
        id: crypto.randomUUID(),
        patientId: patient.id,
        patientName: patient.name,
        practitionerId: practitioner.id,
        practitionerName: practitioner.name,
        specialty: practitioner.specialty,
        slotId: slot.id,
        startTime: slot.startTime,
        endTime: slot.endTime,
        status: 'CONFIRMED',
        rescheduled: false,
        roomId: crypto.randomUUID(),
        reason: reason ? String(reason) : null,
        summary: null,
        cancelReason: null,
        createdAt: new Date().toISOString(),
        startedAt: null,
        completedAt: null,
        cancelledAt: null,
      };

      store.appointments.set(appt.id, appt);
      store.slotKeys.set(sKey, appt.id);
      store.patientKeys.set(pKey, appt.id);
      if (idempotencyKey) {
        store.idempotencyKeys.set(`${patient.id}|${idempotencyKey}`, appt.id);
      }

      Audit.record(patient, 'BOOK', 'appointment', appt.id, req.correlationId);
      res.status(201).json(appt);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/appointments/me', auth, (req: AuthedRequest, res) => {
    res.json(mine(req.user!));
  });

  app.get('/api/appointments', auth, requireRoles('ADMIN'), (req: AuthedRequest, res) => {
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : null;
    const rows = mine(req.user!).filter((a) => !status || a.status === status);
    res.json(rows);
  });

  /** Slot IDs only, so availability can be shown without exposing who booked them. */
  app.get('/api/appointments/booked', auth, (req: AuthedRequest, res) => {
    const practitionerId = String(req.query.practitionerId ?? '');
    const bookedIds = [...store.appointments.values()]
      .filter(
        (a) =>
          a.practitionerId === practitionerId &&
          (a.status === 'PENDING' || a.status === 'CONFIRMED' || a.status === 'IN_PROGRESS'),
      )
      .map((a) => a.slotId);
    res.json(bookedIds);
  });

  app.get('/api/appointments/:id', auth, (req: AuthedRequest, res, next) => {
    try {
      const a = accessible(req.user!, String(req.params.id));
      Audit.record(req.user!, 'READ', 'appointment', a.id, req.correlationId);
      res.json(a);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/appointments/:id/cancel', auth, (req: AuthedRequest, res, next) => {
    try {
      const user = req.user!;
      const a = accessible(user, String(req.params.id));
      requireTransition(a, 'CANCELLED');
      const reason = req.body?.reason ?? null;
      if (reason != null && (typeof reason !== 'string' || reason.length > 300)) {
        throw ApiException.badRequest('reason: must be at most 300 characters');
      }
      if (user.role === 'PATIENT' && Date.now() > new Date(a.startTime).getTime() - cancelCutoffMs) {
        const mins = Math.round(cancelCutoffMs / 60_000);
        throw ApiException.invalidState(
          `Appointments can only be cancelled up to ${mins} minutes before they start. Please contact your practitioner.`,
        );
      }

      store.slotKeys.delete(makeSlotKey(a.practitionerId, a.startTime));
      store.patientKeys.delete(makePatientKey(a.patientId, a.startTime));
      a.status = 'CANCELLED';
      a.cancelledAt = new Date().toISOString();
      a.cancelReason = reason ? String(reason) : null;

      Audit.record(user, 'CANCEL', 'appointment', a.id, req.correlationId);
      res.json(a);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/appointments/:id/reschedule', auth, requireRoles('PATIENT', 'PRACTITIONER'), async (req: AuthedRequest, res, next) => {
    try {
      const user = req.user!;
      const a = accessible(user, String(req.params.id));
      if (user.role === 'ADMIN') throw ApiException.forbidden();
      if (a.status !== 'CONFIRMED') {
        throw ApiException.invalidState('Only confirmed appointments can be rescheduled.');
      }
      const slotId = req.body?.slotId;
      if (typeof slotId !== 'string' || !slotId.trim()) {
        throw ApiException.badRequest('slotId: is required');
      }

      const slot = await fetchOpenSlot(a.practitionerId, slotId, req);

      // Atomic synchronous swap
      if (a.status !== 'CONFIRMED') {
        throw ApiException.invalidState('Only confirmed appointments can be rescheduled.');
      }
      const oldSlotKey = makeSlotKey(a.practitionerId, a.startTime);
      const oldPatientKey = makePatientKey(a.patientId, a.startTime);
      const newSlotKey = makeSlotKey(a.practitionerId, slot.startTime);
      const newPatientKey = makePatientKey(a.patientId, slot.startTime);

      if (newSlotKey !== oldSlotKey && store.slotKeys.has(newSlotKey)) {
        throw ApiException.conflict(SLOT_TAKEN);
      }
      if (patientHasOverlap(a.patientId, slot.startTime, slot.endTime, a.id)) {
        throw ApiException.conflict('The patient already has an appointment at this time.');
      }

      store.slotKeys.delete(oldSlotKey);
      store.patientKeys.delete(oldPatientKey);
      a.slotId = slot.id;
      a.startTime = slot.startTime;
      a.endTime = slot.endTime;
      a.rescheduled = true;
      store.slotKeys.set(newSlotKey, a.id);
      store.patientKeys.set(newPatientKey, a.id);

      Audit.record(user, 'RESCHEDULE', 'appointment', a.id, req.correlationId);
      res.json(a);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/appointments/:id/start', auth, (req: AuthedRequest, res, next) => {
    try {
      const user = req.user!;
      const a = participant(user, String(req.params.id));
      if (a.status === 'IN_PROGRESS') {
        res.json(a);
        return;
      }
      requireTransition(a, 'IN_PROGRESS');
      const now = Date.now();
      const startMs = new Date(a.startTime).getTime();
      const endMs = new Date(a.endTime).getTime();
      if (now < startMs - joinWindowMs) {
        const mins = Math.round(joinWindowMs / 60_000);
        throw ApiException.invalidState(
          `The consultation room opens ${mins} minutes before the appointment.`,
        );
      }
      if (now > endMs) {
        throw ApiException.invalidState('This appointment time has passed.');
      }
      a.status = 'IN_PROGRESS';
      a.startedAt = new Date(now).toISOString();
      Audit.record(user, 'START_CONSULTATION', 'appointment', a.id, req.correlationId);
      res.json(a);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/appointments/:id/complete', auth, requireRoles('PRACTITIONER'), (req: AuthedRequest, res, next) => {
    try {
      const user = req.user!;
      const a = participant(user, String(req.params.id));
      if (a.practitionerId !== user.id) throw ApiException.forbidden();
      requireTransition(a, 'COMPLETED');
      const summary = req.body?.summary ?? null;
      if (summary != null && (typeof summary !== 'string' || summary.length > 4000)) {
        throw ApiException.badRequest('summary: must be at most 4000 characters');
      }
      a.status = 'COMPLETED';
      a.completedAt = new Date().toISOString();
      a.summary = summary ? String(summary) : null;
      Audit.record(user, 'COMPLETE_CONSULTATION', 'appointment', a.id, req.correlationId);
      res.json(a);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/appointments/:id/room', auth, (req: AuthedRequest, res, next) => {
    try {
      const user = req.user!;
      const a = participant(user, String(req.params.id));
      if (a.status !== 'CONFIRMED' && a.status !== 'IN_PROGRESS') {
        throw ApiException.invalidState('This consultation is no longer active.');
      }
      Audit.record(user, 'ROOM_ACCESS', 'appointment', a.id, req.correlationId);
      res.json({
        appointmentId: a.id,
        roomId: a.roomId,
        status: a.status,
        opensAt: new Date(new Date(a.startTime).getTime() - joinWindowMs).toISOString(),
        closesAt: a.endTime,
      });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/appointments/:id', auth, (req: AuthedRequest, res, next) => {
    try {
      const user = req.user!;
      const a = accessible(user, String(req.params.id));
      if (a.status === 'CANCELLED' || a.status === 'FAILED') {
        throw ApiException.invalidState('Cancelled or failed appointments cannot be updated.');
      }
      const { reason, summary } = req.body ?? {};
      if (reason !== undefined) {
        if (reason !== null && (typeof reason !== 'string' || reason.length > 500)) {
          throw ApiException.badRequest('reason: must be at most 500 characters');
        }
        a.reason = reason ? String(reason) : null;
      }
      if (summary !== undefined) {
        if (user.role !== 'PRACTITIONER' && user.role !== 'ADMIN') {
          throw ApiException.forbidden();
        }
        if (summary !== null && (typeof summary !== 'string' || summary.length > 4000)) {
          throw ApiException.badRequest('summary: must be at most 4000 characters');
        }
        a.summary = summary ? String(summary) : null;
      }
      Audit.record(user, 'UPDATE', 'appointment', a.id, req.correlationId);
      res.json(a);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/appointments/:id', auth, (req: AuthedRequest, res, next) => {
    try {
      const user = req.user!;
      const a = accessible(user, String(req.params.id));
      requireTransition(a, 'CANCELLED');
      if (user.role === 'PATIENT' && Date.now() > new Date(a.startTime).getTime() - cancelCutoffMs) {
        const mins = Math.round(cancelCutoffMs / 60_000);
        throw ApiException.invalidState(
          `Appointments can only be cancelled up to ${mins} minutes before they start. Please contact your practitioner.`,
        );
      }
      store.slotKeys.delete(makeSlotKey(a.practitionerId, a.startTime));
      store.patientKeys.delete(makePatientKey(a.patientId, a.startTime));
      a.status = 'CANCELLED';
      a.cancelledAt = new Date().toISOString();
      a.cancelReason = 'Removed via API';
      Audit.record(user, 'DELETE', 'appointment', a.id, req.correlationId);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  app.use(errorHandler);
  return app;
}
