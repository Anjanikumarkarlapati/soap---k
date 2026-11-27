import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import {
  buildAnalyzerContext,
  createSeededMedicalHistories,
  getHistorySpanDays,
  getHistorySpanWeeks,
  parseAnalyzerJson,
} from '../services/medical-history.ts';
import { startPlatformCluster, type PlatformCluster } from '../services/platform.ts';

const FIVE_DEMO_PATIENTS = [
  { id: 'pat-alex', email: 'alex.morgan@healthconnect.dev', name: 'Alex Morgan' },
  { id: 'pat-priya', email: 'priya.shah@healthconnect.dev', name: 'Priya Shah' },
  { id: 'pat-arjun', email: 'arjun.deshmukh@healthconnect.dev', name: 'Arjun Deshmukh' },
  { id: 'pat-kavya', email: 'kavya.nair@healthconnect.dev', name: 'Kavya Nair' },
  { id: 'pat-vikram', email: 'vikram.rao@healthconnect.dev', name: 'Vikram Rao' },
];

describe('Prescription Analyzer pure logic & 5-week medical history helpers', () => {
  it('seeds 5 demo patient histories each covering at least 5 weeks (35+ days) with X-ray reports', () => {
    const histories = createSeededMedicalHistories();
    assert.equal(histories.size, 5);
    for (const demo of FIVE_DEMO_PATIENTS) {
      const h = histories.get(demo.id);
      assert.ok(h, `Missing seeded history for ${demo.id}`);
      assert.ok(h.reports.length >= 5, `Expected >= 5 dated reports for ${demo.id}`);
      assert.ok(getHistorySpanDays(h.reports) >= 35, `Expected >= 35 days span for ${demo.id}, got ${getHistorySpanDays(h.reports)}`);
      assert.ok(getHistorySpanWeeks(h.reports) >= 5, `Expected >= 5 weeks span for ${demo.id}`);
      assert.ok(h.reports.some((r) => r.category === 'X-RAY'), `Expected at least one X-RAY report for ${demo.id}`);
      assert.ok(h.allergies.length >= 1, `Expected allergy guardrail for ${demo.id}`);
      assert.ok(h.emergencyProtocol.length > 20, `Expected emergency protocol for ${demo.id}`);
    }
  });

  it('builds a structured clinical context including X-rays, allergies, and prior prescriptions', () => {
    const histories = createSeededMedicalHistories();
    const kavya = histories.get('pat-kavya')!;
    const ctx = buildAnalyzerContext(kavya, [
      {
        id: 'rx-kavya-1',
        appointmentId: 'apt-kavya-w1',
        patientId: 'pat-kavya',
        patientName: 'Kavya Nair',
        practitionerId: 'prc-meera',
        practitionerName: 'Dr. Meera Iyer',
        status: 'FINALIZED',
        notes: 'Strictly avoid NSAIDs',
        items: [
          {
            medicineName: 'Paracetamol (Acetaminophen)',
            dosage: '650 mg',
            frequency: 'Every 8 hours',
            duration: '10 days',
            instructions: 'After food',
          },
        ],
        createdAt: '2026-10-20T10:00:00.000Z',
        updatedAt: '2026-10-20T10:10:00.000Z',
        finalizedAt: '2026-10-20T10:10:00.000Z',
      },
    ]);
    assert.match(ctx, /Left Wrist X-Ray/);
    assert.match(ctx, /NSAIDs/);
    assert.match(ctx, /Paracetamol/);
  });

  it('parses valid exact-medicine JSON and rejects malformed payloads', () => {
    const parsed = parseAnalyzerJson(`\`\`\`json
    {
      "exactMedicine": {
        "name": "Salbutamol Sulfate MDI",
        "dosage": "200 mcg (2 puffs)",
        "frequency": "Every 20 minutes up to 3 doses in acute rescue",
        "duration": "Immediate emergency rescue",
        "route": "Inhalation via spacer"
      },
      "urgencyLevel": "EMERGENCY",
      "allergyAndInteractionCheck": "Safe; avoids documented Beta-blocker and Aspirin allergies.",
      "clinicalRationale": "Chest X-ray and Week 5 SpO2 dip to 93% show reactive airway bronchospasm.",
      "citedEvidence": ["Week 1 Chest X-Ray", "Week 5 Nocturnal SpO2 Diary", "Rx rx-priya-1"],
      "emergencyActions": ["Administer 2 puffs via spacer", "Call 112 / 108 if SpO2 < 92%"],
      "assistantReply": "For this acute wheezing episode, the exact medicine considered for use is Salbutamol Sulfate MDI (200 mcg via spacer)."
    }
    \`\`\``);
    assert.equal(parsed.exactMedicine.name, 'Salbutamol Sulfate MDI');
    assert.equal(parsed.urgencyLevel, 'EMERGENCY');
    assert.equal(parsed.citedEvidence.length, 3);

    assert.throws(() => parseAnalyzerJson('not valid json'), /invalid JSON/i);
    assert.throws(() => parseAnalyzerJson('{"exactMedicine": {"name": ""}}'), /missing required exactMedicine/i);
  });
});

describe('Prescription Analyzer & 5 Demo Patient Accounts API integration', () => {
  let cluster: PlatformCluster;
  let gatewayServer: http.Server;
  let baseUrl = '';

  const reqJson = async (
    path: string,
    opts: { method?: string; token?: string; body?: unknown } = {},
  ) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method: opts.method || 'GET',
      headers: {
        ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    return { status: res.status, data };
  };

  const loginAs = async (email: string): Promise<string> => {
    const res = await reqJson('/api/auth/login', {
      method: 'POST',
      body: { email, password: 'HealthConnect#2026' },
    });
    assert.equal(res.status, 200, `Login failed for ${email}`);
    return res.data.token as string;
  };

  before(async () => {
    process.env.NODE_ENV = 'test';
    cluster = await startPlatformCluster({ seedDemo: true, authRateLimit: 100, apiRateLimit: 1000 });
    gatewayServer = http.createServer(cluster.gatewayApp);
    await new Promise<void>((resolve) => gatewayServer.listen(0, '127.0.0.1', () => resolve()));
    const addr = gatewayServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve) => gatewayServer.close(() => resolve()));
    await cluster.stop();
  });

  it('logs in all 5 demo patient accounts and returns 5+ week histories with X-rays & prior prescriptions', async () => {
    for (const demo of FIVE_DEMO_PATIENTS) {
      const token = await loginAs(demo.email);

      const historyRes = await reqJson('/api/patients/me/medical-history', { token });
      assert.equal(historyRes.status, 200, `Expected 200 medical-history for ${demo.id}`);
      assert.equal(historyRes.data.patientId, demo.id);
      assert.ok(historyRes.data.spanDays >= 35, `Expected >= 35 days history for ${demo.id}`);
      assert.ok(historyRes.data.spanWeeks >= 5, `Expected >= 5 weeks history for ${demo.id}`);
      assert.ok(
        historyRes.data.reports.some((r: { category: string }) => r.category === 'X-RAY'),
        `Expected X-RAY report for ${demo.id}`,
      );

      const rxRes = await reqJson('/api/prescriptions/me', { token });
      assert.equal(rxRes.status, 200);
      assert.ok(rxRes.data.length >= 3, `Expected >= 3 finalized prior prescriptions for ${demo.id}`);
    }
  });

  it('enforces RBAC, IDOR protection, and input validation on history, roster, and analyzer endpoints', async () => {
    const priyaToken = await loginAs('priya.shah@healthconnect.dev');
    const meeraToken = await loginAs('meera.iyer@healthconnect.dev');

    // Unauthenticated rejected
    const unauth = await reqJson('/api/prescriptions/analyze', {
      method: 'POST',
      body: { message: 'Check my meds' },
    });
    assert.equal(unauth.status, 401);

    // Patient cannot read another patient's medical history (IDOR -> 403)
    const idorHistory = await reqJson('/api/patients/pat-alex/medical-history', { token: priyaToken });
    assert.equal(idorHistory.status, 403);

    // Patient cannot run analyzer on another patient (IDOR -> 403)
    const idorAnalyze = await reqJson('/api/prescriptions/analyze', {
      method: 'POST',
      token: priyaToken,
      body: { patientId: 'pat-alex', message: 'What medicine for Alex?' },
    });
    assert.equal(idorAnalyze.status, 403);

    // Empty message rejected (400)
    const emptyMsg = await reqJson('/api/prescriptions/analyze', {
      method: 'POST',
      token: priyaToken,
      body: { message: '   ' },
    });
    assert.equal(emptyMsg.status, 400);

    // Oversized message rejected (400)
    const hugeMsg = await reqJson('/api/prescriptions/analyze', {
      method: 'POST',
      token: priyaToken,
      body: { message: 'a'.repeat(1005) },
    });
    assert.equal(hugeMsg.status, 400);

    // Patient cannot list clinician roster (403); Practitioner gets all 5 demo patients (200)
    const patientRoster = await reqJson('/api/patients/roster', { token: priyaToken });
    assert.equal(patientRoster.status, 403);

    const practitionerRoster = await reqJson('/api/patients/roster', { token: meeraToken });
    assert.equal(practitionerRoster.status, 200);
    assert.equal(practitionerRoster.data.length, 5);

    // Verify 5 distinct doctors exist in practitioner directory
    const docsRes = await reqJson('/api/practitioners', { token: priyaToken });
    assert.equal(docsRes.status, 200);
    assert.ok(docsRes.data.length >= 5, 'Expected at least 5 doctors in practitioner directory');
  });
});
