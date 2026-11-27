import express from 'express';
import {
  ApiException,
  Audit,
  type AuthedRequest,
  JwtService,
  correlationMiddleware,
  createJwtAuthMiddleware,
  errorHandler,
  isPastDate,
  isValidEmail,
  isValidPhone,
  requireRoles,
} from './common.ts';
import type { DiscoveryClient } from './eureka.ts';
import {
  createSeededMedicalHistories,
  getHistorySpanDays,
  getHistorySpanWeeks,
  listDemoPatientRoster,
  type PatientMedicalHistory,
} from './medical-history.ts';

export interface PatientRecord {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  dateOfBirth: string | null;
  status: string;
  createdAt: string;
}

export interface PatientStore {
  patients: Map<string, PatientRecord>;
  histories: Map<string, PatientMedicalHistory>;
}

export function createPatientStore(seedDemo = process.env.DEMO_DATA !== 'false'): PatientStore {
  const patients = new Map<string, PatientRecord>();
  const histories = seedDemo ? createSeededMedicalHistories() : new Map<string, PatientMedicalHistory>();
  if (seedDemo) {
    const now = new Date().toISOString();
    const demoPatients: PatientRecord[] = [
      {
        id: 'pat-alex',
        name: 'Alex Morgan',
        email: 'alex.morgan@healthconnect.dev',
        phone: '+91 98450 21408',
        dateOfBirth: '1991-04-12',
        status: 'ACTIVE',
        createdAt: now,
      },
      {
        id: 'pat-priya',
        name: 'Priya Shah',
        email: 'priya.shah@healthconnect.dev',
        phone: '+91 98201 77432',
        dateOfBirth: '1986-09-03',
        status: 'ACTIVE',
        createdAt: now,
      },
      {
        id: 'pat-arjun',
        name: 'Arjun Deshmukh',
        email: 'arjun.deshmukh@healthconnect.dev',
        phone: '+91 98220 44109',
        dateOfBirth: '1972-02-19',
        status: 'ACTIVE',
        createdAt: now,
      },
      {
        id: 'pat-kavya',
        name: 'Kavya Nair',
        email: 'kavya.nair@healthconnect.dev',
        phone: '+91 98470 55100',
        dateOfBirth: '1995-07-24',
        status: 'ACTIVE',
        createdAt: now,
      },
      {
        id: 'pat-vikram',
        name: 'Vikram Rao',
        email: 'vikram.rao@healthconnect.dev',
        phone: '+91 99001 66230',
        dateOfBirth: '1978-11-08',
        status: 'ACTIVE',
        createdAt: now,
      },
    ];
    for (const p of demoPatients) {
      patients.set(p.id, p);
    }
  }
  return { patients, histories };
}

export function createPatientServiceApp(
  store: PatientStore,
  jwtService: JwtService,
  discovery: DiscoveryClient,
  instanceId = 'patient-service-1',
) {
  const app = express();
  app.use(express.json());
  app.use(correlationMiddleware);

  const auth = createJwtAuthMiddleware(jwtService);

  app.get('/actuator/health', (_req, res) => {
    res.json({ status: 'UP', service: 'PATIENT-SERVICE', instanceId });
  });

  const ensureSelf = (req: AuthedRequest): PatientRecord => {
    const me = req.user!;
    let p = store.patients.get(me.id);
    if (!p) {
      p = {
        id: me.id,
        name: me.name,
        email: me.email,
        phone: null,
        dateOfBirth: null,
        status: 'ACTIVE',
        createdAt: new Date().toISOString(),
      };
      store.patients.set(p.id, p);
    }
    return p;
  };

  app.get('/api/patients/me', auth, requireRoles('PATIENT'), (req: AuthedRequest, res) => {
    res.json(ensureSelf(req));
  });

  app.put('/api/patients/me', auth, requireRoles('PATIENT'), (req: AuthedRequest, res, next) => {
    try {
      const { name, phone, dateOfBirth } = req.body ?? {};
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
        throw ApiException.badRequest('name: is required and must be at most 100 characters');
      }
      if (!isValidPhone(phone)) {
        throw ApiException.badRequest('phone: must be a phone number');
      }
      if (!isPastDate(dateOfBirth)) {
        throw ApiException.badRequest('dateOfBirth: must be a valid date in the past');
      }
      const p = ensureSelf(req);
      p.name = name.trim();
      p.phone = phone ? String(phone) : null;
      p.dateOfBirth = dateOfBirth ? String(dateOfBirth) : null;
      Audit.record(req.user!, 'UPDATE', 'patient', p.id, req.correlationId);
      res.json(p);
    } catch (err) {
      next(err);
    }
  });

  const formatHistoryResponse = (patientId: string, fallbackName: string): PatientMedicalHistory & { spanDays: number; spanWeeks: number } => {
    const existing = store.histories.get(patientId);
    const record: PatientMedicalHistory = existing ?? {
      patientId,
      patientName: fallbackName,
      age: 34,
      sex: 'Unspecified',
      bloodGroup: 'Unknown',
      primaryCondition: 'General Preventive Care',
      allergies: [],
      chronicConditions: [],
      emergencyContact: 'Not provided',
      emergencyProtocol: 'Follow standard clinical triage and India emergency services (112 / 108) if acute red-flag symptoms occur.',
      reports: [],
    };
    return {
      ...record,
      spanDays: getHistorySpanDays(record.reports),
      spanWeeks: getHistorySpanWeeks(record.reports),
    };
  };

  app.get('/api/patients/roster', auth, requireRoles('PRACTITIONER', 'ADMIN'), (req: AuthedRequest, res) => {
    Audit.record(req.user!, 'LIST', 'patient-roster', '*', req.correlationId);
    res.json(listDemoPatientRoster(store.histories));
  });

  app.get('/api/patients/me/medical-history', auth, requireRoles('PATIENT'), (req: AuthedRequest, res) => {
    const p = ensureSelf(req);
    Audit.record(req.user!, 'READ', 'medical-history', p.id, req.correlationId);
    res.json(formatHistoryResponse(p.id, p.name));
  });

  app.get('/api/patients/:id/medical-history', auth, (req: AuthedRequest, res, next) => {
    try {
      const me = req.user!;
      const id = String(req.params.id);
      const allowed = me.role === 'ADMIN' || me.role === 'PRACTITIONER' || me.id === id;
      if (!allowed) throw ApiException.forbidden();
      const p = store.patients.get(id);
      if (!p && !store.histories.has(id)) throw ApiException.notFound('Patient medical history');
      Audit.record(me, 'READ', 'medical-history', id, req.correlationId);
      res.json(formatHistoryResponse(id, p?.name ?? 'Patient'));
    } catch (err) {
      next(err);
    }
  });

  /** Least privilege: self, admin, or a practitioner who has an appointment with this patient. */
  app.get('/api/patients/:id', auth, async (req: AuthedRequest, res, next) => {
    try {
      const me = req.user!;
      const id = String(req.params.id);
      let allowed = me.role === 'ADMIN' || me.id === id;
      if (!allowed && me.role === 'PRACTITIONER') {
        const mine = await discovery.callJson<Array<{ patientId: string }>>(
          'APPOINTMENT-SERVICE',
          '/api/appointments/me',
          { authHeader: req.rawAuthHeader, correlationId: req.correlationId },
        );
        allowed = Array.isArray(mine) && mine.some((a) => a.patientId === id);
      }
      if (!allowed) throw ApiException.forbidden();
      const p = store.patients.get(id);
      if (!p) throw ApiException.notFound('Patient');
      Audit.record(me, 'READ', 'patient', id, req.correlationId);
      res.json(p);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/patients', auth, requireRoles('ADMIN'), (req: AuthedRequest, res) => {
    Audit.record(req.user!, 'LIST', 'patient', '*', req.correlationId);
    res.json([...store.patients.values()]);
  });

  app.post('/api/patients', auth, requireRoles('ADMIN'), (req: AuthedRequest, res, next) => {
    try {
      const { userId, name, email, phone, dateOfBirth } = req.body ?? {};
      if (typeof userId !== 'string' || !userId.trim() || userId.length > 64) {
        throw ApiException.badRequest('userId: is required');
      }
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
        throw ApiException.badRequest('name: is required');
      }
      if (email && !isValidEmail(email)) {
        throw ApiException.badRequest('email: must be valid');
      }
      if (!isValidPhone(phone)) {
        throw ApiException.badRequest('phone: must be a phone number');
      }
      if (!isPastDate(dateOfBirth)) {
        throw ApiException.badRequest('dateOfBirth: must be in the past');
      }
      if (store.patients.has(userId)) {
        throw ApiException.conflict('A patient profile already exists for this account');
      }
      const p: PatientRecord = {
        id: userId,
        name: name.trim(),
        email: email ? String(email) : null,
        phone: phone ? String(phone) : null,
        dateOfBirth: dateOfBirth ? String(dateOfBirth) : null,
        status: 'ACTIVE',
        createdAt: new Date().toISOString(),
      };
      store.patients.set(p.id, p);
      Audit.record(req.user!, 'CREATE', 'patient', p.id, req.correlationId);
      res.status(201).json(p);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/patients/:id', auth, (req: AuthedRequest, res, next) => {
    try {
      const me = req.user!;
      const id = String(req.params.id);
      if (me.role !== 'ADMIN' && me.id !== id) throw ApiException.forbidden();
      const p = store.patients.get(id);
      if (!p) throw ApiException.notFound('Patient');
      const { name, phone, dateOfBirth } = req.body ?? {};
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
        throw ApiException.badRequest('name: is required and must be at most 100 characters');
      }
      if (!isValidPhone(phone)) {
        throw ApiException.badRequest('phone: must be a phone number');
      }
      if (!isPastDate(dateOfBirth)) {
        throw ApiException.badRequest('dateOfBirth: must be a valid date in the past');
      }
      p.name = name.trim();
      p.phone = phone ? String(phone) : null;
      p.dateOfBirth = dateOfBirth ? String(dateOfBirth) : null;
      Audit.record(me, 'UPDATE', 'patient', p.id, req.correlationId);
      res.json(p);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/patients/:id', auth, requireRoles('ADMIN'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const p = store.patients.get(id);
      if (!p) throw ApiException.notFound('Patient');
      p.status = 'INACTIVE';
      Audit.record(req.user!, 'DEACTIVATE', 'patient', id, req.correlationId);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  app.use(errorHandler);
  return app;
}
