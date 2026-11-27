import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';

export type Role = 'PATIENT' | 'PRACTITIONER' | 'ADMIN';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
  correlationId?: string;
  rawAuthHeader?: string;
}

export const CID_HEADER = 'X-Correlation-Id';

export class ApiException extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }

  static badRequest(message: string): ApiException {
    return new ApiException(400, message);
  }

  static unauthorized(message = 'Missing, invalid or expired token'): ApiException {
    return new ApiException(401, message);
  }

  static forbidden(message = 'You do not have access to this record'): ApiException {
    return new ApiException(403, message);
  }

  static notFound(entity: string): ApiException {
    return new ApiException(404, `${entity} not found`);
  }

  static conflict(message: string): ApiException {
    return new ApiException(409, message);
  }

  static invalidState(message: string): ApiException {
    return new ApiException(422, message);
  }

  static tooManyRequests(message: string): ApiException {
    return new ApiException(429, message);
  }
}

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

export class JwtService {
  private readonly secret: string;
  private readonly issuer: string;
  readonly ttlSeconds: number;

  constructor(
    secret = process.env.JWT_SECRET || EPHEMERAL_FALLBACK_SECRET,
    issuer = 'healthconnect-auth',
    ttlSeconds = Number(process.env.JWT_TTL_SECONDS || 7200),
  ) {
    this.secret = secret;
    this.issuer = issuer;
    this.ttlSeconds = ttlSeconds;
  }

  issue(user: AuthUser): string {
    return jwt.sign(
      {
        name: user.name,
        email: user.email,
        role: user.role,
      },
      this.secret,
      {
        algorithm: 'HS256',
        issuer: this.issuer,
        subject: user.id,
        expiresIn: this.ttlSeconds,
      },
    );
  }

  verify(authHeaderOrToken?: string | null): AuthUser | null {
    if (!authHeaderOrToken) return null;
    const token = authHeaderOrToken.startsWith('Bearer ')
      ? authHeaderOrToken.slice(7).trim()
      : authHeaderOrToken.trim();
    if (!token) return null;
    try {
      const decoded = jwt.verify(token, this.secret, {
        algorithms: ['HS256'],
        issuer: this.issuer,
      });
      if (typeof decoded === 'string' || !decoded.sub) return null;
      const role = decoded.role;
      if (role !== 'PATIENT' && role !== 'PRACTITIONER' && role !== 'ADMIN') return null;
      return {
        id: String(decoded.sub),
        name: String(decoded.name ?? ''),
        email: String(decoded.email ?? ''),
        role,
      };
    } catch {
      return null;
    }
  }
}

export interface AuditEntry {
  timestamp: string;
  actorId: string;
  actorRole: Role;
  action: string;
  entity: string;
  entityId: string;
  correlationId: string;
}

const auditEntries: AuditEntry[] = [];

export const Audit = {
  record(actor: AuthUser, action: string, entity: string, entityId: string, correlationId = ''): void {
    const entry: AuditEntry = {
      timestamp: new Date().toISOString(),
      actorId: actor.id,
      actorRole: actor.role,
      action,
      entity,
      entityId,
      correlationId,
    };
    auditEntries.push(entry);
    if (auditEntries.length > 500) auditEntries.shift();
    if (process.env.NODE_ENV !== 'test') {
      console.info(
        `[AUDIT] cid=${correlationId || '-'} actor=${actor.id} role=${actor.role} action=${action} entity=${entity} id=${entityId}`,
      );
    }
  },
  recent(): AuditEntry[] {
    return [...auditEntries];
  },
};

export function correlationMiddleware(req: AuthedRequest, res: Response, next: NextFunction): void {
  const incoming = req.header(CID_HEADER);
  const cid = incoming && incoming.trim().length > 0 && incoming.length <= 64 ? incoming.trim() : crypto.randomUUID();
  req.correlationId = cid;
  res.setHeader(CID_HEADER, cid);
  next();
}

export function createJwtAuthMiddleware(jwtService: JwtService) {
  return (req: AuthedRequest, _res: Response, next: NextFunction): void => {
    const authHeader = req.header('Authorization');
    const user = jwtService.verify(authHeader);
    if (!user) {
      next(ApiException.unauthorized());
      return;
    }
    req.user = user;
    req.rawAuthHeader = authHeader;
    next();
  };
}

export function requireRoles(...roles: Role[]) {
  return (req: AuthedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(ApiException.unauthorized());
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(ApiException.forbidden());
      return;
    }
    next();
  };
}

const STATUS_REASONS: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  422: 'Unprocessable Entity',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
};

export function errorHandler(err: unknown, req: AuthedRequest, res: Response, _next: NextFunction): void {
  const cid = req.correlationId || '';
  if (err instanceof ApiException) {
    res.status(err.status).json({
      status: err.status,
      error: STATUS_REASONS[err.status] || 'Error',
      message: err.message,
      correlationId: cid,
    });
    return;
  }
  const syntaxErr = err as { status?: number; type?: string };
  if (syntaxErr?.status === 400 && syntaxErr?.type === 'entity.parse.failed') {
    res.status(400).json({
      status: 400,
      error: 'Bad Request',
      message: 'Invalid JSON request body',
      correlationId: cid,
    });
    return;
  }
  if (process.env.NODE_ENV !== 'test') {
    console.error(`[ERROR] cid=${cid}`, err);
  }
  res.status(500).json({
    status: 500,
    error: 'Internal Server Error',
    message: 'Something went wrong on our side. Please try again.',
    correlationId: cid,
  });
}

export function isValidEmail(email: unknown): email is string {
  return typeof email === 'string' && /^\S+@\S+\.\S+$/.test(email.trim()) && email.trim().length <= 150;
}

export function isValidPhone(phone: unknown): boolean {
  if (phone === null || phone === undefined || phone === '') return true;
  return typeof phone === 'string' && phone.length <= 30 && /^[0-9+()\-\s]*$/.test(phone);
}

export function isPastDate(dateStr: unknown): boolean {
  if (dateStr === null || dateStr === undefined || dateStr === '') return true;
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsed = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  return parsed.getTime() < today.getTime();
}
