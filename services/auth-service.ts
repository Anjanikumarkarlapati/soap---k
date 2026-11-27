import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import express from 'express';
import {
  ApiException,
  Audit,
  type AuthedRequest,
  type AuthUser,
  type Role,
  JwtService,
  correlationMiddleware,
  createJwtAuthMiddleware,
  errorHandler,
  isValidEmail,
  requireRoles,
} from './common.ts';

export interface AppUserRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: Role;
  active: boolean;
  createdAt: string;
}

interface LoginAttempt {
  failures: number;
  lockedUntil: number | null;
}

export interface AuthStore {
  users: Map<string, AppUserRecord>;
  attempts: Map<string, LoginAttempt>;
}

export function createAuthStore(seedDemo = process.env.DEMO_DATA !== 'false'): AuthStore {
  const users = new Map<string, AppUserRecord>();
  const attempts = new Map<string, LoginAttempt>();

  if (seedDemo) {
    const demoPassword = process.env.DEMO_PASSWORD || 'HealthConnect#2026';
    const hash = bcrypt.hashSync(demoPassword, 8);
    const now = new Date().toISOString();
    const seeds: Array<[string, string, string, Role]> = [
      ['adm-0001', 'admin@healthconnect.dev', 'Jordan Admin', 'ADMIN'],
      ['prc-meera', 'meera.iyer@healthconnect.dev', 'Dr. Meera Iyer', 'PRACTITIONER'],
      ['prc-james', 'james.okafor@healthconnect.dev', 'Dr. James Okafor', 'PRACTITIONER'],
      ['prc-sofia', 'sofia.lindqvist@healthconnect.dev', 'Dr. Sofia Lindqvist', 'PRACTITIONER'],
      ['prc-rohan', 'rohan.kulkarni@healthconnect.dev', 'Dr. Rohan Kulkarni', 'PRACTITIONER'],
      ['prc-ananya', 'ananya.menon@healthconnect.dev', 'Dr. Ananya Menon', 'PRACTITIONER'],
      ['pat-alex', 'alex.morgan@healthconnect.dev', 'Alex Morgan', 'PATIENT'],
      ['pat-priya', 'priya.shah@healthconnect.dev', 'Priya Shah', 'PATIENT'],
      ['pat-arjun', 'arjun.deshmukh@healthconnect.dev', 'Arjun Deshmukh', 'PATIENT'],
      ['pat-kavya', 'kavya.nair@healthconnect.dev', 'Kavya Nair', 'PATIENT'],
      ['pat-vikram', 'vikram.rao@healthconnect.dev', 'Vikram Rao', 'PATIENT'],
    ];
    for (const [id, email, name, role] of seeds) {
      users.set(id, { id, email, name, passwordHash: hash, role, active: true, createdAt: now });
    }
  }

  return { users, attempts };
}

function userView(u: AppUserRecord) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    active: u.active,
    createdAt: u.createdAt,
  };
}

export function createAuthServiceApp(
  store: AuthStore,
  jwtService: JwtService,
  options: { maxFailures?: number; lockoutMs?: number; instanceId?: string } = {},
) {
  const maxFailures = options.maxFailures ?? 5;
  const lockoutMs = options.lockoutMs ?? 15 * 60 * 1000;
  const instanceId = options.instanceId ?? 'auth-service-1';

  const app = express();
  app.use(express.json());
  app.use(correlationMiddleware);

  const auth = createJwtAuthMiddleware(jwtService);

  const findByEmail = (email: string): AppUserRecord | undefined => {
    const needle = email.trim().toLowerCase();
    for (const u of store.users.values()) {
      if (u.email.toLowerCase() === needle) return u;
    }
    return undefined;
  };

  const issueResponse = (u: AppUserRecord) => {
    const principal: AuthUser = { id: u.id, name: u.name, email: u.email, role: u.role };
    return {
      token: jwtService.issue(principal),
      expiresInSeconds: jwtService.ttlSeconds,
      user: userView(u),
    };
  };

  app.get('/actuator/health', (_req, res) => {
    res.json({ status: 'UP', service: 'AUTH-SERVICE', instanceId });
  });

  app.post('/api/auth/login', async (req: AuthedRequest, res, next) => {
    try {
      const { email, password } = req.body ?? {};
      if (!isValidEmail(email) || typeof password !== 'string' || !password || password.length > 100) {
        throw ApiException.badRequest('Enter a valid email and password.');
      }
      const key = email.trim().toLowerCase();
      const attempt = store.attempts.get(key);
      if (attempt?.lockedUntil && attempt.lockedUntil > Date.now()) {
        throw ApiException.tooManyRequests('Too many failed sign-in attempts. Please try again later.');
      }
      const user = findByEmail(email);
      const valid = user ? await bcrypt.compare(password, user.passwordHash) : false;
      if (!user || !valid) {
        const failures = attempt && !attempt.lockedUntil ? attempt.failures + 1 : 1;
        store.attempts.set(key, {
          failures,
          lockedUntil: failures >= maxFailures ? Date.now() + lockoutMs : null,
        });
        throw ApiException.unauthorized('Invalid email or password');
      }
      store.attempts.delete(key);
      if (!user.active) {
        throw ApiException.forbidden('This account is deactivated. Contact support.');
      }
      res.json(issueResponse(user));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/register', async (req: AuthedRequest, res, next) => {
    try {
      const { name, email, password } = req.body ?? {};
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
        throw ApiException.badRequest('name: is required and must be at most 100 characters');
      }
      if (!isValidEmail(email)) {
        throw ApiException.badRequest('email: must be a valid email address');
      }
      if (typeof password !== 'string' || password.length < 8 || password.length > 100) {
        throw ApiException.badRequest('password: must be between 8 and 100 characters');
      }
      if (findByEmail(email)) {
        throw ApiException.conflict('An account with this email already exists');
      }
      const user: AppUserRecord = {
        id: crypto.randomUUID(),
        email: email.trim().toLowerCase(),
        name: name.trim(),
        passwordHash: await bcrypt.hash(password, 8),
        role: 'PATIENT',
        active: true,
        createdAt: new Date().toISOString(),
      };
      store.users.set(user.id, user);
      res.status(201).json(issueResponse(user));
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/auth/me', auth, (req: AuthedRequest, res, next) => {
    try {
      const u = store.users.get(req.user!.id);
      if (!u) throw ApiException.notFound('Account');
      res.json(userView(u));
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/auth/users', auth, requireRoles('ADMIN'), (_req, res) => {
    res.json([...store.users.values()].map(userView));
  });

  app.post('/api/auth/users', auth, requireRoles('ADMIN'), async (req: AuthedRequest, res, next) => {
    try {
      const { name, email, password, role } = req.body ?? {};
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
        throw ApiException.badRequest('name: is required');
      }
      if (!isValidEmail(email)) {
        throw ApiException.badRequest('email: must be a valid email address');
      }
      if (typeof password !== 'string' || password.length < 8 || password.length > 100) {
        throw ApiException.badRequest('password: must be at least 8 characters');
      }
      if (role !== 'PATIENT' && role !== 'PRACTITIONER' && role !== 'ADMIN') {
        throw ApiException.badRequest('role: must be PATIENT, PRACTITIONER or ADMIN');
      }
      if (findByEmail(email)) {
        throw ApiException.conflict('An account with this email already exists');
      }
      const u: AppUserRecord = {
        id: crypto.randomUUID(),
        email: email.trim().toLowerCase(),
        name: name.trim(),
        passwordHash: await bcrypt.hash(password, 8),
        role,
        active: true,
        createdAt: new Date().toISOString(),
      };
      store.users.set(u.id, u);
      Audit.record(req.user!, 'CREATE', 'user', u.id, req.correlationId);
      res.status(201).json(userView(u));
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/auth/users/:id/active', auth, requireRoles('ADMIN'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const rawValue = req.query.value;
      if (rawValue !== 'true' && rawValue !== 'false') {
        throw ApiException.badRequest('value: must be true or false');
      }
      const value = rawValue === 'true';
      if (id === req.user!.id) {
        throw ApiException.invalidState('You cannot deactivate your own account');
      }
      const u = store.users.get(id);
      if (!u) throw ApiException.notFound('Account');
      u.active = value;
      Audit.record(req.user!, value ? 'ACTIVATE' : 'DEACTIVATE', 'user', id, req.correlationId);
      res.json(userView(u));
    } catch (err) {
      next(err);
    }
  });

  app.use(errorHandler);
  return app;
}
