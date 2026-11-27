import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express, { type Express, type Request, type Response } from 'express';
import {
  ApiException,
  type AuthedRequest,
  CID_HEADER,
  JwtService,
  correlationMiddleware,
  errorHandler,
} from './common.ts';
import { DiscoveryClient, EurekaServer } from './eureka.ts';
import { createAuthServiceApp, createAuthStore } from './auth-service.ts';
import { createPatientServiceApp, createPatientStore } from './patient-service.ts';
import { createPractitionerServiceApp, createPractitionerStore } from './practitioner-service.ts';
import { createAppointmentServiceApp, createAppointmentStore } from './appointment-service.ts';
import { createPrescriptionServiceApp, createPrescriptionStore } from './prescription-service.ts';
import { seedClinicalDemoData } from './seed-clinical.ts';

const SERVICE_DIRECTORY: Array<[string, string]> = [
  ['AUTH-SERVICE', 'Sign-in & accounts'],
  ['PATIENT-SERVICE', 'Patient records'],
  ['PRACTITIONER-SERVICE', 'Practitioner directory'],
  ['APPOINTMENT-SERVICE', 'Appointments & consultations'],
  ['PRESCRIPTION-SERVICE', 'Digital prescriptions'],
];

export interface PlatformCluster {
  eureka: EurekaServer;
  discovery: DiscoveryClient;
  jwtService: JwtService;
  gatewayApp: Express;
  stop: () => Promise<void>;
}

async function listenEphemeral(app: Express): Promise<{ server: http.Server; baseUrl: string }> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

function resolveRouteTarget(path: string): string | null {
  if (path.startsWith('/api/auth')) return 'AUTH-SERVICE';
  if (path.startsWith('/api/patients')) return 'PATIENT-SERVICE';
  if (path.startsWith('/api/practitioners')) return 'PRACTITIONER-SERVICE';
  if (/^\/api\/appointments\/[^/]+\/prescription$/.test(path)) return 'PRESCRIPTION-SERVICE';
  if (path.startsWith('/api/appointments')) return 'APPOINTMENT-SERVICE';
  if (path.startsWith('/api/prescriptions')) return 'PRESCRIPTION-SERVICE';
  return null;
}

export async function startPlatformCluster(options: {
  seedDemo?: boolean;
  jwtSecret?: string;
  authRateLimit?: number;
  apiRateLimit?: number;
} = {}): Promise<PlatformCluster> {
  const seedDemo = options.seedDemo ?? process.env.DEMO_DATA !== 'false';
  const jwtService = new JwtService(options.jwtSecret);
  const eureka = new EurekaServer();
  await eureka.start(0);
  const discovery = new DiscoveryClient(eureka);

  const authStore = createAuthStore(seedDemo);
  const patientStore = createPatientStore(seedDemo);
  const practitionerStore = createPractitionerStore(seedDemo);
  const appointmentStore = createAppointmentStore();
  const prescriptionStore = createPrescriptionStore();
  if (seedDemo) {
    seedClinicalDemoData(appointmentStore, prescriptionStore);
  }

  const servers: http.Server[] = [];

  const mountService = async (appName: string, instanceId: string, app: Express) => {
    const { server, baseUrl } = await listenEphemeral(app);
    servers.push(server);
    await discovery.registerInstance(appName, instanceId, baseUrl);
  };

  // Start microservices and register them in Eureka.
  // PRACTITIONER-SERVICE and APPOINTMENT-SERVICE run 2 load-balanced replicas each (matching docker-compose.yml).
  await mountService('AUTH-SERVICE', 'auth-service-1', createAuthServiceApp(authStore, jwtService, { instanceId: 'auth-service-1' }));
  await mountService('PATIENT-SERVICE', 'patient-service-1', createPatientServiceApp(patientStore, jwtService, discovery, 'patient-service-1'));
  await mountService('PRACTITIONER-SERVICE', 'practitioner-service-1', createPractitionerServiceApp(practitionerStore, jwtService, discovery, 'practitioner-service-1'));
  await mountService('PRACTITIONER-SERVICE', 'practitioner-service-2', createPractitionerServiceApp(practitionerStore, jwtService, discovery, 'practitioner-service-2'));
  await mountService('APPOINTMENT-SERVICE', 'appointment-service-1', createAppointmentServiceApp(appointmentStore, jwtService, discovery, { instanceId: 'appointment-service-1' }));
  await mountService('APPOINTMENT-SERVICE', 'appointment-service-2', createAppointmentServiceApp(appointmentStore, jwtService, discovery, { instanceId: 'appointment-service-2' }));
  await mountService('PRESCRIPTION-SERVICE', 'prescription-service-1', createPrescriptionServiceApp(prescriptionStore, jwtService, discovery, 'prescription-service-1'));

  // API Gateway (EdgeFilter + Eureka Status + Round-Robin Load-Balanced Reverse Proxy)
  const gatewayApp = express();
  const authLimit = options.authRateLimit ?? 30;
  const apiLimit = options.apiRateLimit ?? 300;
  const windows = new Map<string, [number, number]>();

  const allowRate = (key: string, limit: number): boolean => {
    const minute = Math.floor(Date.now() / 60_000);
    if (windows.size > 50_000) {
      for (const [k, w] of windows.entries()) {
        if (w[0] !== minute) windows.delete(k);
      }
    }
    const existing = windows.get(key);
    const next: [number, number] = !existing || existing[0] !== minute ? [minute, 1] : [minute, existing[1] + 1];
    windows.set(key, next);
    return next[1] <= limit;
  };

  gatewayApp.use('/api', correlationMiddleware);

  // Public gateway health probe
  gatewayApp.get('/api/health', (_req, res) => {
    res.json({ status: 'UP', gateway: 'UP', eureka: eureka.baseUrl ? 'UP' : 'DOWN' });
  });

  // EdgeFilter: Rate limiting + JWT pre-check on all /api/* routes
  gatewayApp.use('/api', (req: AuthedRequest, res: Response, next) => {
    const fullPath = `/api${req.path}`;
    const publicAuth = fullPath === '/api/auth/login' || fullPath === '/api/auth/register';
    const claims = jwtService.verify(req.header('Authorization'));
    const clientIp = req.header('X-Real-IP') || req.ip || 'unknown';
    const clientKey = claims ? `user:${claims.id}` : `ip:${clientIp}`;

    if (!allowRate(`${publicAuth ? 'auth|' : 'api|'}${clientKey}`, publicAuth ? authLimit : apiLimit)) {
      next(ApiException.tooManyRequests('Too many requests. Please wait a moment and try again.'));
      return;
    }

    if (!publicAuth && req.method !== 'OPTIONS' && !claims) {
      next(ApiException.unauthorized('Missing, invalid or expired token'));
      return;
    }
    req.user = claims ?? undefined;
    next();
  });

  // Admin-only Eureka-backed system status summary (matches SystemStatusController.java)
  gatewayApp.get('/api/system/status', (req: AuthedRequest, res, next) => {
    if (!req.user) {
      next(ApiException.unauthorized());
      return;
    }
    if (req.user.role !== 'ADMIN') {
      next(ApiException.forbidden());
      return;
    }
    const services = SERVICE_DIRECTORY.map(([serviceId, friendlyName]) => {
      const count = discovery.getInstances(serviceId).length;
      return { name: friendlyName, instances: count, status: count > 0 ? 'UP' : 'DOWN' };
    });
    res.json({ gateway: 'UP', services });
  });

  // Admin-only Eureka registry introspection (for observing live instances & load-balancing counts)
  gatewayApp.get('/api/eureka/apps', (req: AuthedRequest, res, next) => {
    if (!req.user || req.user.role !== 'ADMIN') {
      next(ApiException.forbidden());
      return;
    }
    res.json({ applications: eureka.getAllApps() });
  });

  // Load-balanced API Gateway reverse proxy for all business microservices
  gatewayApp.use('/api', express.raw({ type: '*/*', limit: '2mb' }), async (req: AuthedRequest, res: Response, next) => {
    try {
      const targetService = resolveRouteTarget(req.originalUrl.split('?')[0]);
      if (!targetService) {
        next(ApiException.notFound('Endpoint'));
        return;
      }

      const instance = discovery.chooseInstance(targetService);
      const upstreamUrl = `${instance.baseUrl}${req.originalUrl}`;
      const forwardHeaders: Record<string, string> = {};
      if (req.header('Content-Type')) forwardHeaders['Content-Type'] = req.header('Content-Type')!;
      if (req.header('Authorization')) forwardHeaders.Authorization = req.header('Authorization')!;
      if (req.header('Idempotency-Key')) forwardHeaders['Idempotency-Key'] = req.header('Idempotency-Key')!;
      if (req.correlationId) forwardHeaders[CID_HEADER] = req.correlationId;

      const hasBody = req.method !== 'GET' && req.method !== 'HEAD' && Buffer.isBuffer(req.body) && req.body.length > 0;
      const controller = new AbortController();
      const timeoutMs = req.originalUrl.startsWith('/api/prescriptions/analyze') ? 35_000 : 5_000;
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const upstreamRes = await fetch(upstreamUrl, {
          method: req.method,
          headers: forwardHeaders,
          body: hasBody ? req.body : undefined,
          signal: controller.signal,
        });
        res.status(upstreamRes.status);
        res.setHeader('X-Served-By-Instance', instance.instanceId);
        const contentType = upstreamRes.headers.get('content-type');
        if (contentType) res.setHeader('Content-Type', contentType);
        const buf = Buffer.from(await upstreamRes.arrayBuffer());
        res.send(buf);
      } finally {
        clearTimeout(timeout);
      }
    } catch (err) {
      if (err instanceof ApiException) {
        next(err);
        return;
      }
      next(new ApiException(503, 'This service is temporarily unavailable. Please try again shortly.'));
    }
  });

  gatewayApp.use('/api', errorHandler);

  return {
    eureka,
    discovery,
    jwtService,
    gatewayApp,
    stop: async () => {
      await discovery.shutdown();
      await Promise.all(
        servers.map((s) => new Promise<void>((resolve) => s.close(() => resolve()))),
      );
      await eureka.stop();
    },
  };
}
