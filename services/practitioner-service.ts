import crypto from 'node:crypto';
import express from 'express';
import {
  ApiException,
  Audit,
  type AuthedRequest,
  JwtService,
  correlationMiddleware,
  createJwtAuthMiddleware,
  errorHandler,
  requireRoles,
} from './common.ts';
import type { DiscoveryClient } from './eureka.ts';

export interface PractitionerRecord {
  id: string;
  name: string;
  specialty: string;
  credentials: string | null;
  bio: string | null;
  languages: string | null;
  yearsExperience: number | null;
  verified: boolean;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
}

export interface SlotRecord {
  id: string;
  practitionerId: string;
  startTime: string;
  endTime: string;
}

export interface PractitionerStore {
  practitioners: Map<string, PractitionerRecord>;
  slots: Map<string, SlotRecord>;
}

export function createPractitionerStore(seedDemo = process.env.DEMO_DATA !== 'false'): PractitionerStore {
  const practitioners = new Map<string, PractitionerRecord>();
  const slots = new Map<string, SlotRecord>();

  if (seedDemo) {
    const nowIso = new Date().toISOString();
    const seeds: Array<[string, string, string, string, string, string, number]> = [
      [
        'prc-meera',
        'Dr. Meera Iyer',
        'General Medicine',
        'MBBS, MD (Internal Medicine)',
        'Focuses on preventive care, chronic condition follow-ups and everyday health concerns.',
        'English, Hindi, Tamil',
        12,
      ],
      [
        'prc-james',
        'Dr. James Okafor',
        'Dermatology',
        'MD, Board Certified Dermatologist',
        'Treats skin, hair and nail conditions with an emphasis on clear, practical treatment plans.',
        'English, Yoruba',
        9,
      ],
      [
        'prc-sofia',
        'Dr. Sofia Lindqvist',
        'Pediatrics',
        'MD, Pediatric Specialist',
        'Supports families with child wellness visits, development questions and common childhood illnesses.',
        'English, Swedish',
        15,
      ],
      [
        'prc-rohan',
        'Dr. Rohan Kulkarni',
        'Cardiology',
        'MBBS, MD, DM (Cardiology)',
        'Specializes in preventive cardiology, blood pressure optimization, ECG interpretation and lipid management.',
        'English, Hindi, Marathi',
        14,
      ],
      [
        'prc-ananya',
        'Dr. Ananya Menon',
        'Pulmonology',
        'MBBS, MD (Pulmonary Medicine)',
        'Manages asthma, allergic bronchitis, chest imaging reviews and remote respiratory monitoring.',
        'English, Malayalam, Hindi',
        11,
      ],
    ];

    for (const [id, name, specialty, credentials, bio, languages, yearsExperience] of seeds) {
      practitioners.set(id, {
        id,
        name,
        specialty,
        credentials,
        bio,
        languages,
        yearsExperience,
        verified: true,
        status: 'ACTIVE',
        createdAt: nowIso,
      });
    }

    // Immediate slots starting in ~10 minutes (within join window) so end-to-end flow can be tested immediately,
    // plus Mon-Sat schedule for the next 10 days.
    const firstStartMs = Math.ceil((Date.now() + 10 * 60_000) / (5 * 60_000)) * (5 * 60_000);
    for (const practitionerId of ['prc-meera', 'prc-james', 'prc-sofia', 'prc-rohan', 'prc-ananya']) {
      for (let i = 0; i < 6; i++) {
        const start = new Date(firstStartMs + i * 30 * 60_000);
        const end = new Date(start.getTime() + 30 * 60_000);
        const id = crypto.randomUUID();
        slots.set(id, { id, practitionerId, startTime: start.toISOString(), endTime: end.toISOString() });
      }
      const baseDay = new Date();
      baseDay.setHours(0, 0, 0, 0);
      for (let day = 1; day <= 10; day++) {
        const d = new Date(baseDay.getTime() + day * 24 * 60 * 60_000);
        if (d.getDay() === 0) continue; // skip Sunday
        for (const [startHour, endHour] of [
          [9, 12],
          [14, 17],
        ]) {
          for (let h = startHour; h < endHour; h++) {
            for (const m of [0, 30]) {
              const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m, 0, 0);
              const end = new Date(start.getTime() + 30 * 60_000);
              const id = crypto.randomUUID();
              slots.set(id, { id, practitionerId, startTime: start.toISOString(), endTime: end.toISOString() });
            }
          }
        }
      }
    }
  }

  return { practitioners, slots };
}

function slotKey(startTime: string, endTime: string): string {
  return `${new Date(startTime).getTime()}|${new Date(endTime).getTime()}`;
}

export function createPractitionerServiceApp(
  store: PractitionerStore,
  jwtService: JwtService,
  discovery: DiscoveryClient,
  instanceId = 'practitioner-service-1',
) {
  const app = express();
  app.use(express.json());
  app.use(correlationMiddleware);

  const auth = createJwtAuthMiddleware(jwtService);

  app.get('/actuator/health', (_req, res) => {
    res.json({ status: 'UP', service: 'PRACTITIONER-SERVICE', instanceId });
  });

  const futureSlots = (practitionerId: string): SlotRecord[] => {
    const now = Date.now();
    return [...store.slots.values()]
      .filter((s) => s.practitionerId === practitionerId && new Date(s.startTime).getTime() > now)
      .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  };

  const withNextAvailable = (p: PractitionerRecord) => {
    const next = futureSlots(p.id)[0];
    return {
      ...p,
      nextAvailable: next ? next.startTime : null,
    };
  };

  const requireOwnerOrAdmin = (req: AuthedRequest, id: string) => {
    const me = req.user!;
    if (me.role !== 'ADMIN' && !(me.role === 'PRACTITIONER' && me.id === id)) {
      throw ApiException.forbidden();
    }
  };

  const validateProfileBody = (body: Record<string, unknown>) => {
    const { name, specialty, credentials, bio, languages, yearsExperience } = body;
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
      throw ApiException.badRequest('name: is required and must be at most 100 characters');
    }
    if (typeof specialty !== 'string' || !specialty.trim() || specialty.trim().length > 80) {
      throw ApiException.badRequest('specialty: is required and must be at most 80 characters');
    }
    if (credentials != null && (typeof credentials !== 'string' || credentials.length > 200)) {
      throw ApiException.badRequest('credentials: must be at most 200 characters');
    }
    if (bio != null && (typeof bio !== 'string' || bio.length > 2000)) {
      throw ApiException.badRequest('bio: must be at most 2000 characters');
    }
    if (languages != null && (typeof languages !== 'string' || languages.length > 200)) {
      throw ApiException.badRequest('languages: must be at most 200 characters');
    }
    if (yearsExperience != null && (typeof yearsExperience !== 'number' || yearsExperience < 0 || yearsExperience > 70)) {
      throw ApiException.badRequest('yearsExperience: must be between 0 and 70');
    }
  };

  app.post('/api/practitioners', auth, requireRoles('PRACTITIONER', 'ADMIN'), (req: AuthedRequest, res, next) => {
    try {
      const me = req.user!;
      const body = (req.body ?? {}) as Record<string, unknown>;
      validateProfileBody(body);
      const id = me.role === 'ADMIN' ? String(body.userId ?? '').trim() : me.id;
      if (!id || id.length > 64) {
        throw ApiException.badRequest('userId: is required');
      }
      if (store.practitioners.has(id)) {
        throw ApiException.conflict('A practitioner profile already exists for this account');
      }
      const p: PractitionerRecord = {
        id,
        name: String(body.name).trim(),
        specialty: String(body.specialty).trim(),
        credentials: body.credentials ? String(body.credentials) : null,
        bio: body.bio ? String(body.bio) : null,
        languages: body.languages ? String(body.languages) : null,
        yearsExperience: typeof body.yearsExperience === 'number' ? body.yearsExperience : null,
        verified: me.role === 'ADMIN' && typeof body.verified === 'boolean' ? body.verified : false,
        status: 'ACTIVE',
        createdAt: new Date().toISOString(),
      };
      store.practitioners.set(id, p);
      Audit.record(me, 'CREATE', 'practitioner', id, req.correlationId);
      res.status(201).json(withNextAvailable(p));
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/practitioners', auth, (req: AuthedRequest, res) => {
    const me = req.user!;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const specialty = typeof req.query.specialty === 'string' ? req.query.specialty.trim().toLowerCase() : '';
    const all = req.query.all === 'true';

    const list = [...store.practitioners.values()]
      .filter((p) => (all && me.role === 'ADMIN') || p.status === 'ACTIVE')
      .filter((p) => !specialty || p.specialty.toLowerCase() === specialty)
      .filter((p) => !q || `${p.name} ${p.specialty} ${p.languages ?? ''}`.toLowerCase().includes(q))
      .map(withNextAvailable);

    res.json(list);
  });

  app.get('/api/practitioners/:id', auth, (req: AuthedRequest, res, next) => {
    try {
      const me = req.user!;
      const id = String(req.params.id);
      const p = store.practitioners.get(id);
      if (!p || (p.status !== 'ACTIVE' && me.role !== 'ADMIN' && me.id !== p.id)) {
        throw ApiException.notFound('Practitioner');
      }
      res.json(withNextAvailable(p));
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/practitioners/:id', auth, (req: AuthedRequest, res, next) => {
    try {
      const me = req.user!;
      const id = String(req.params.id);
      requireOwnerOrAdmin(req, id);
      const body = (req.body ?? {}) as Record<string, unknown>;
      validateProfileBody(body);
      const p = store.practitioners.get(id);
      if (!p) throw ApiException.notFound('Practitioner');
      p.name = String(body.name).trim();
      p.specialty = String(body.specialty).trim();
      p.credentials = body.credentials ? String(body.credentials) : null;
      p.bio = body.bio ? String(body.bio) : null;
      p.languages = body.languages ? String(body.languages) : null;
      p.yearsExperience = typeof body.yearsExperience === 'number' ? body.yearsExperience : null;
      if (me.role === 'ADMIN' && typeof body.verified === 'boolean') {
        p.verified = body.verified;
      }
      Audit.record(me, 'UPDATE', 'practitioner', id, req.correlationId);
      res.json(withNextAvailable(p));
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/practitioners/:id', auth, requireRoles('ADMIN'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const p = store.practitioners.get(id);
      if (!p) throw ApiException.notFound('Practitioner');
      p.status = 'INACTIVE';
      Audit.record(req.user!, 'DEACTIVATE', 'practitioner', id, req.correlationId);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/practitioners/:id/availability', auth, (req: AuthedRequest, res) => {
    res.json(futureSlots(String(req.params.id)));
  });

  app.put('/api/practitioners/:id/availability', auth, async (req: AuthedRequest, res, next) => {
    try {
      const me = req.user!;
      const id = String(req.params.id);
      requireOwnerOrAdmin(req, id);
      if (!store.practitioners.has(id)) throw ApiException.notFound('Practitioner');

      const rawSlots = req.body?.slots;
      if (!Array.isArray(rawSlots) || rawSlots.length > 500) {
        throw ApiException.badRequest('slots: must be an array of at most 500 slots');
      }

      const now = Date.now();
      const parsed = rawSlots.map((item: { startTime?: string; endTime?: string }) => {
        const startMs = new Date(String(item?.startTime ?? '')).getTime();
        const endMs = new Date(String(item?.endTime ?? '')).getTime();
        if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
          throw ApiException.badRequest('Each slot must have valid startTime and endTime');
        }
        return { startMs, endMs, startTime: new Date(startMs).toISOString(), endTime: new Date(endMs).toISOString() };
      });
      parsed.sort((a, b) => a.startMs - b.startMs);

      for (let i = 0; i < parsed.length; i++) {
        const s = parsed[i];
        const durationMin = (s.endMs - s.startMs) / 60_000;
        if (s.startMs <= now) {
          throw ApiException.badRequest('Availability must be in the future');
        }
        if (durationMin < 10 || durationMin > 240) {
          throw ApiException.badRequest('Each slot must be between 10 minutes and 4 hours long');
        }
        if (i > 0 && s.startMs < parsed[i - 1].endMs) {
          throw ApiException.badRequest('Availability slots must not overlap');
        }
      }

      const current = futureSlots(id);
      const wantedKeys = new Set(parsed.map((w) => slotKey(w.startTime, w.endTime)));
      const currentKeys = new Set(current.map((s) => slotKey(s.startTime, s.endTime)));
      const removed = current.filter((s) => !wantedKeys.has(slotKey(s.startTime, s.endTime)));

      if (removed.length > 0) {
        const booked = await discovery.callJson<string[]>(
          'APPOINTMENT-SERVICE',
          `/api/appointments/booked?practitionerId=${encodeURIComponent(id)}`,
          { authHeader: req.rawAuthHeader, correlationId: req.correlationId },
        );
        const bookedSet = new Set(booked || []);
        if (removed.some((s) => bookedSet.has(s.id))) {
          throw ApiException.conflict('Booked slots cannot be removed. Cancel or reschedule those appointments first.');
        }
      }

      for (const s of removed) {
        store.slots.delete(s.id);
      }
      for (const w of parsed) {
        if (!currentKeys.has(slotKey(w.startTime, w.endTime))) {
          const slotId = crypto.randomUUID();
          store.slots.set(slotId, {
            id: slotId,
            practitionerId: id,
            startTime: w.startTime,
            endTime: w.endTime,
          });
        }
      }

      Audit.record(me, 'UPDATE_AVAILABILITY', 'practitioner', id, req.correlationId);
      res.json(futureSlots(id));
    } catch (err) {
      next(err);
    }
  });

  app.use(errorHandler);
  return app;
}
