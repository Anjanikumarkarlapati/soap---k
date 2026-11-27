import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { ApiException, CID_HEADER } from './common.ts';

export interface ServiceInstance {
  appName: string;
  instanceId: string;
  baseUrl: string;
  status: 'UP' | 'DOWN';
  registeredAt: string;
  lastHeartbeatAt: number;
  requestsServed: number;
}

export class EurekaServer {
  private readonly registry = new Map<string, Map<string, ServiceInstance>>();
  private readonly leaseExpirationMs: number;
  private server: http.Server | null = null;
  private evictionTimer: NodeJS.Timeout | null = null;
  baseUrl = '';

  constructor(leaseExpirationMs = 30_000) {
    this.leaseExpirationMs = leaseExpirationMs;
  }

  register(appName: string, instanceId: string, baseUrl: string): ServiceInstance {
    const key = appName.toUpperCase();
    let appMap = this.registry.get(key);
    if (!appMap) {
      appMap = new Map();
      this.registry.set(key, appMap);
    }
    const existing = appMap.get(instanceId);
    const instance: ServiceInstance = {
      appName: key,
      instanceId,
      baseUrl,
      status: 'UP',
      registeredAt: existing?.registeredAt ?? new Date().toISOString(),
      lastHeartbeatAt: Date.now(),
      requestsServed: existing?.requestsServed ?? 0,
    };
    appMap.set(instanceId, instance);
    return instance;
  }

  heartbeat(appName: string, instanceId: string): boolean {
    const inst = this.registry.get(appName.toUpperCase())?.get(instanceId);
    if (!inst) return false;
    inst.lastHeartbeatAt = Date.now();
    inst.status = 'UP';
    return true;
  }

  deregister(appName: string, instanceId: string): boolean {
    return this.registry.get(appName.toUpperCase())?.delete(instanceId) ?? false;
  }

  getInstances(appName: string): ServiceInstance[] {
    this.evictExpired();
    const appMap = this.registry.get(appName.toUpperCase());
    if (!appMap) return [];
    return [...appMap.values()].filter((i) => i.status === 'UP');
  }

  getAllApps(): Record<string, ServiceInstance[]> {
    this.evictExpired();
    const out: Record<string, ServiceInstance[]> = {};
    for (const [appName, appMap] of this.registry.entries()) {
      out[appName] = [...appMap.values()].filter((i) => i.status === 'UP');
    }
    return out;
  }

  evictExpired(): void {
    const cutoff = Date.now() - this.leaseExpirationMs;
    for (const [appName, appMap] of this.registry.entries()) {
      for (const [id, inst] of appMap.entries()) {
        if (inst.lastHeartbeatAt < cutoff) {
          appMap.delete(id);
        }
      }
      if (appMap.size === 0) this.registry.delete(appName);
    }
  }

  async start(port = 0): Promise<string> {
    const app = express();
    app.use(express.json());

    app.get('/actuator/health', (_req, res) => {
      res.json({ status: 'UP', component: 'eureka-server' });
    });

    app.get('/eureka/apps', (_req, res) => {
      res.json({ applications: this.getAllApps() });
    });

    app.get('/eureka/apps/:appName', (req, res) => {
      const instances = this.getInstances(req.params.appName);
      res.json({ appName: req.params.appName.toUpperCase(), instances });
    });

    app.post('/eureka/apps/:appName', (req, res) => {
      const { instanceId, baseUrl } = req.body ?? {};
      if (!instanceId || !baseUrl) {
        res.status(400).json({ message: 'instanceId and baseUrl are required' });
        return;
      }
      const inst = this.register(req.params.appName, String(instanceId), String(baseUrl));
      res.status(201).json(inst);
    });

    app.put('/eureka/apps/:appName/:instanceId', (req, res) => {
      const ok = this.heartbeat(req.params.appName, req.params.instanceId);
      if (!ok) {
        res.status(404).json({ message: 'Instance not found' });
        return;
      }
      res.status(200).json({ status: 'RENEWED' });
    });

    app.delete('/eureka/apps/:appName/:instanceId', (req, res) => {
      this.deregister(req.params.appName, req.params.instanceId);
      res.status(204).end();
    });

    this.server = http.createServer(app);
    await new Promise<void>((resolve) => {
      this.server!.listen(port, '127.0.0.1', () => resolve());
    });
    const addr = this.server.address() as AddressInfo;
    this.baseUrl = `http://127.0.0.1:${addr.port}`;

    this.evictionTimer = setInterval(() => this.evictExpired(), 10_000);
    this.evictionTimer.unref();
    return this.baseUrl;
  }

  async stop(): Promise<void> {
    if (this.evictionTimer) clearInterval(this.evictionTimer);
    if (this.server) {
      await new Promise<void>((resolve) => this.server!.close(() => resolve()));
      this.server = null;
    }
  }
}

/**
 * Load-balanced Eureka Discovery Client.
 * Performs round-robin selection across registered UP instances and tracks distribution.
 */
export class DiscoveryClient {
  private readonly eureka: EurekaServer;
  private readonly cursors = new Map<string, number>();
  private readonly heartbeats: NodeJS.Timeout[] = [];
  private readonly registrations: Array<{ appName: string; instanceId: string }> = [];

  constructor(eureka: EurekaServer) {
    this.eureka = eureka;
  }

  async registerInstance(appName: string, instanceId: string, baseUrl: string): Promise<void> {
    const key = appName.toUpperCase();
    const res = await fetch(`${this.eureka.baseUrl}/eureka/apps/${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ instanceId, baseUrl }),
    });
    if (!res.ok) throw new Error(`Eureka registration failed for ${key}/${instanceId}`);
    this.registrations.push({ appName: key, instanceId });

    const timer = setInterval(() => {
      fetch(`${this.eureka.baseUrl}/eureka/apps/${encodeURIComponent(key)}/${encodeURIComponent(instanceId)}`, {
        method: 'PUT',
      }).catch(() => {});
    }, 10_000);
    timer.unref();
    this.heartbeats.push(timer);
  }

  getInstances(appName: string): ServiceInstance[] {
    return this.eureka.getInstances(appName);
  }

  chooseInstance(appName: string): ServiceInstance {
    const key = appName.toUpperCase();
    const instances = this.eureka.getInstances(key);
    if (instances.length === 0) {
      throw new ApiException(503, 'This service is temporarily unavailable. Please try again shortly.');
    }
    const idx = this.cursors.get(key) ?? 0;
    const chosen = instances[idx % instances.length];
    this.cursors.set(key, (idx + 1) % instances.length);
    chosen.requestsServed += 1;
    return chosen;
  }

  async callJson<T>(
    appName: string,
    path: string,
    options: { method?: string; authHeader?: string; correlationId?: string; body?: unknown } = {},
  ): Promise<T> {
    const instance = this.chooseInstance(appName);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5_000);
    try {
      const res = await fetch(`${instance.baseUrl}${path}`, {
        method: options.method || 'GET',
        headers: {
          ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(options.authHeader ? { Authorization: options.authHeader } : {}),
          ...(options.correlationId ? { [CID_HEADER]: options.correlationId } : {}),
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
      if (res.status === 204) return null as T;
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const message = (data as { message?: string } | null)?.message || 'Upstream service request failed';
        throw new ApiException(res.status, message);
      }
      return data as T;
    } catch (err) {
      if (err instanceof ApiException) throw err;
      throw new ApiException(503, 'This service is temporarily unavailable. Please try again shortly.');
    } finally {
      clearTimeout(timeout);
    }
  }

  async shutdown(): Promise<void> {
    for (const t of this.heartbeats) clearInterval(t);
    this.heartbeats.length = 0;
    for (const reg of this.registrations) {
      this.eureka.deregister(reg.appName, reg.instanceId);
    }
    this.registrations.length = 0;
  }
}
