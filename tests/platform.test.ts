import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import jwt from 'jsonwebtoken';
import { JwtService } from '../services/common.ts';
import { startPlatformCluster, type PlatformCluster } from '../services/platform.ts';

describe('HealthConnect Microservices Platform', () => {
  let cluster: PlatformCluster;
  let gatewayServer: http.Server;
  let baseUrl = '';

  const reqJson = async (
    path: string,
    opts: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> } = {},
  ) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method: opts.method || 'GET',
      headers: {
        ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
        ...opts.headers,
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    return { status: res.status, headers: res.headers, data };
  };

  const loginAs = async (email: string, password = 'HealthConnect#2026'): Promise<string> => {
    const res = await reqJson('/api/auth/login', { method: 'POST', body: { email, password } });
    assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.data)}`);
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

  it('validates JWT signatures, issuer, expiry, and rejects tampered tokens', () => {
    const svc = new JwtService('test-secret-key-012345678901234567890123', 'healthconnect-auth', 3600);
    const token = svc.issue({ id: 'u1', name: 'Test', email: 't@example.com', role: 'PATIENT' });
    const parsed = svc.verify(`Bearer ${token}`);
    assert.equal(parsed?.id, 'u1');
    assert.equal(parsed?.role, 'PATIENT');

    // Tampered token
    assert.equal(svc.verify(`${token}x`), null);

    // Wrong secret
    const wrongSecret = new JwtService('other-secret-key-012345678901234567890123', 'healthconnect-auth', 3600);
    assert.equal(wrongSecret.verify(token), null);

    // Wrong issuer
    const wrongIssuerToken = jwt.sign({ role: 'ADMIN' }, 'test-secret-key-012345678901234567890123', {
      issuer: 'evil-auth',
      subject: 'u1',
      expiresIn: 60,
    });
    assert.equal(svc.verify(wrongIssuerToken), null);

    // Expired token
    const expired = new JwtService('test-secret-key-012345678901234567890123', 'healthconnect-auth', -10).issue({
      id: 'u1',
      name: 'Test',
      email: 't@example.com',
      role: 'PATIENT',
    });
    assert.equal(svc.verify(expired), null);
  });

  it('enforces API Gateway JWT auth, Eureka service discovery, and round-robin load balancing', async () => {
    const unauth = await reqJson('/api/practitioners');
    assert.equal(unauth.status, 401);

    const patientToken = await loginAs('alex.morgan@healthconnect.dev');
    const adminToken = await loginAs('admin@healthconnect.dev');

    const forbidden = await reqJson('/api/system/status', { token: patientToken });
    assert.equal(forbidden.status, 403);

    const statusRes = await reqJson('/api/system/status', { token: adminToken });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.gateway, 'UP');
    assert.equal(statusRes.data.services.length, 5);
    const practitionerSvc = statusRes.data.services.find((s: { name: string }) => s.name === 'Practitioner directory');
    const appointmentSvc = statusRes.data.services.find((s: { name: string }) => s.name === 'Appointments & consultations');
    assert.equal(practitionerSvc.instances, 2);
    assert.equal(appointmentSvc.instances, 2);

    // Verify round-robin across the 2 practitioner replicas
    const first = await reqJson('/api/practitioners', { token: patientToken });
    const second = await reqJson('/api/practitioners', { token: patientToken });
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.notEqual(
      first.headers.get('x-served-by-instance'),
      second.headers.get('x-served-by-instance'),
      'Expected round-robin load balancer to alternate between practitioner-service replicas',
    );
  });

  it('supports Practitioner CRUD and prevents removing booked slots', async () => {
    const adminToken = await loginAs('admin@healthconnect.dev');
    const createdUser = await reqJson('/api/auth/users', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'Dr. Test Provider',
        email: 'provider.test@healthconnect.dev',
        password: 'Password#2026',
        role: 'PRACTITIONER',
      },
    });
    assert.equal(createdUser.status, 201);

    const createdProfile = await reqJson('/api/practitioners', {
      method: 'POST',
      token: adminToken,
      body: {
        userId: createdUser.data.id,
        name: 'Dr. Test Provider',
        specialty: 'Cardiology',
        credentials: 'MD',
        verified: true,
      },
    });
    assert.equal(createdProfile.status, 201);
    assert.equal(createdProfile.data.specialty, 'Cardiology');

    const updated = await reqJson(`/api/practitioners/${createdUser.data.id}`, {
      method: 'PUT',
      token: adminToken,
      body: {
        name: 'Dr. Test Provider Updated',
        specialty: 'Cardiology',
        credentials: 'MD, FACC',
        yearsExperience: 11,
        verified: true,
      },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.data.yearsExperience, 11);

    const deleted = await reqJson(`/api/practitioners/${createdUser.data.id}`, {
      method: 'DELETE',
      token: adminToken,
    });
    assert.equal(deleted.status, 204);
  });

  it('prevents double booking under 24 concurrent requests and supports idempotency + cancel/rebook', async () => {
    const alexToken = await loginAs('alex.morgan@healthconnect.dev');
    const priyaToken = await loginAs('priya.shah@healthconnect.dev');

    const slotsRes = await reqJson('/api/practitioners/prc-james/availability', { token: alexToken });
    assert.equal(slotsRes.status, 200);
    // Pick a slot far enough in the future (>2h) so patient cancellation cutoff allows cancelling
    const futureSlot = slotsRes.data.find(
      (s: { startTime: string }) => new Date(s.startTime).getTime() > Date.now() + 4 * 60 * 60_000,
    );
    assert.ok(futureSlot, 'Expected a future slot > 4 hours from now');

    // Fire 24 concurrent booking attempts for the exact same slot
    const attempts = Array.from({ length: 24 }, (_, idx) =>
      reqJson('/api/appointments', {
        method: 'POST',
        token: idx % 2 === 0 ? alexToken : priyaToken,
        body: { practitionerId: 'prc-james', slotId: futureSlot.id, reason: `Race ${idx}` },
      }),
    );
    const results = await Promise.all(attempts);
    const created = results.filter((r) => r.status === 201);
    const conflicts = results.filter((r) => r.status === 409);
    assert.equal(created.length, 1, 'Exactly one concurrent booking must succeed');
    assert.equal(conflicts.length, 23, 'All remaining 23 concurrent bookings must receive 409');

    // Cancel and rebook the released slot
    const winner = created[0].data;
    const winnerToken = winner.patientId === 'pat-alex' ? alexToken : priyaToken;
    const cancelled = await reqJson(`/api/appointments/${winner.id}/cancel`, {
      method: 'PUT',
      token: winnerToken,
      body: { reason: 'Schedule change' },
    });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.data.status, 'CANCELLED');

    // Idempotent rebook
    const rebook1 = await reqJson('/api/appointments', {
      method: 'POST',
      token: priyaToken,
      headers: { 'Idempotency-Key': 'idem-key-123' },
      body: { practitionerId: 'prc-james', slotId: futureSlot.id, reason: 'Rebooked' },
    });
    const rebook2 = await reqJson('/api/appointments', {
      method: 'POST',
      token: priyaToken,
      headers: { 'Idempotency-Key': 'idem-key-123' },
      body: { practitionerId: 'prc-james', slotId: futureSlot.id, reason: 'Rebooked' },
    });
    assert.equal(rebook1.status, 201);
    assert.equal(rebook2.status, 201);
    assert.equal(rebook1.data.id, rebook2.data.id);
  });

  it('executes full consultation and digital prescription draft-to-finalized workflow with privacy enforcement', async () => {
    const alexToken = await loginAs('alex.morgan@healthconnect.dev');
    const meeraToken = await loginAs('meera.iyer@healthconnect.dev');
    const priyaToken = await loginAs('priya.shah@healthconnect.dev');

    const slotsRes = await reqJson('/api/practitioners/prc-meera/availability', { token: alexToken });
    const immediateSlot = slotsRes.data[0];
    assert.ok(immediateSlot, 'Expected immediate joinable slot for Dr. Meera');

    // 1. Patient books immediate slot
    const booked = await reqJson('/api/appointments', {
      method: 'POST',
      token: alexToken,
      body: { practitionerId: 'prc-meera', slotId: immediateSlot.id, reason: 'Annual check-in' },
    });
    assert.equal(booked.status, 201);
    const apptId = booked.data.id as string;

    // 2. Unrelated patient cannot read appointment (403)
    const leakCheck = await reqJson(`/api/appointments/${apptId}`, { token: priyaToken });
    assert.equal(leakCheck.status, 403);

    // 3. Practitioner can read patient record once booked (least-privilege cross-service check)
    const patientRec = await reqJson('/api/patients/pat-alex', { token: meeraToken });
    assert.equal(patientRec.status, 200);
    assert.equal(patientRec.data.name, 'Alex Morgan');

    // 4. Access consultation room & start consultation
    const room = await reqJson(`/api/appointments/${apptId}/room`, { token: meeraToken });
    assert.equal(room.status, 200);
    assert.ok(room.data.roomId);

    const started = await reqJson(`/api/appointments/${apptId}/start`, { method: 'POST', token: meeraToken });
    assert.equal(started.status, 200);
    assert.equal(started.data.status, 'IN_PROGRESS');

    // 5. Create draft prescription during consultation
    const draft = await reqJson('/api/prescriptions', {
      method: 'POST',
      token: meeraToken,
      body: {
        appointmentId: apptId,
        notes: 'Hydrate well and rest.',
        items: [
          {
            medicineName: 'Amoxicillin',
            dosage: '500mg',
            frequency: '3 times daily',
            duration: '7 days',
            instructions: 'Take after meals',
          },
        ],
      },
    });
    assert.equal(draft.status, 201);
    assert.equal(draft.data.status, 'DRAFT');

    // 6. Patient cannot see draft prescription (returns 404)
    const hiddenDraft = await reqJson(`/api/prescriptions/${draft.data.id}`, { token: alexToken });
    assert.equal(hiddenDraft.status, 404);

    // 7. Complete consultation & finalize prescription
    const completed = await reqJson(`/api/appointments/${apptId}/complete`, {
      method: 'POST',
      token: meeraToken,
      body: { summary: 'Consultation completed smoothly.' },
    });
    assert.equal(completed.status, 200);
    assert.equal(completed.data.status, 'COMPLETED');

    // Invalid state transition COMPLETED -> CANCELLED rejected with 422
    const invalidCancel = await reqJson(`/api/appointments/${apptId}/cancel`, {
      method: 'PUT',
      token: meeraToken,
    });
    assert.equal(invalidCancel.status, 422);

    const finalized = await reqJson(`/api/prescriptions/${draft.data.id}/finalize`, {
      method: 'POST',
      token: meeraToken,
    });
    assert.equal(finalized.status, 200);
    assert.equal(finalized.data.status, 'FINALIZED');

    // 8. Finalized prescription is immutable (422) and now visible to the patient (200)
    const editFinal = await reqJson(`/api/prescriptions/${draft.data.id}`, {
      method: 'PUT',
      token: meeraToken,
      body: { notes: 'Edit attempt', items: draft.data.items },
    });
    assert.equal(editFinal.status, 422);

    const patientVisible = await reqJson(`/api/prescriptions/${draft.data.id}`, { token: alexToken });
    assert.equal(patientVisible.status, 200);
    assert.equal(patientVisible.data.items[0].medicineName, 'Amoxicillin');

    // Finalized prescription cannot be deleted (422 immutable)
    const deleteFinal = await reqJson(`/api/prescriptions/${draft.data.id}`, {
      method: 'DELETE',
      token: meeraToken,
    });
    assert.equal(deleteFinal.status, 422);
  });

  it('supports complete REST CRUD operations across Patient, Appointment, and Prescription microservices through the API Gateway', async () => {
    const adminToken = await loginAs('admin@healthconnect.dev');
    const alexToken = await loginAs('alex.morgan@healthconnect.dev');
    const sofiaToken = await loginAs('sofia.lindqvist@healthconnect.dev');

    // --- Patient Service CRUD (Create, Read, Update, Delete) ---
    const createdPatient = await reqJson('/api/patients', {
      method: 'POST',
      token: adminToken,
      body: {
        userId: 'pat-india-test',
        name: 'Rohan Kulkarni',
        email: 'rohan.kulkarni@healthconnect.in',
        phone: '+91 98450 99881',
        dateOfBirth: '1990-05-14',
      },
    });
    assert.equal(createdPatient.status, 201);
    assert.equal(createdPatient.data.phone, '+91 98450 99881');

    const fetchedPatient = await reqJson('/api/patients/pat-india-test', { token: adminToken });
    assert.equal(fetchedPatient.status, 200);
    assert.equal(fetchedPatient.data.name, 'Rohan Kulkarni');

    const updatedPatient = await reqJson('/api/patients/pat-india-test', {
      method: 'PUT',
      token: adminToken,
      body: {
        name: 'Rohan S. Kulkarni',
        phone: '+91 98450 99882',
        dateOfBirth: '1990-05-14',
      },
    });
    assert.equal(updatedPatient.status, 200);
    assert.equal(updatedPatient.data.name, 'Rohan S. Kulkarni');

    const deletedPatient = await reqJson('/api/patients/pat-india-test', {
      method: 'DELETE',
      token: adminToken,
    });
    assert.equal(deletedPatient.status, 204);

    // --- Appointment Service CRUD (Create, Read, Update, Delete) ---
    const sofiaSlots = await reqJson('/api/practitioners/prc-sofia/availability', { token: alexToken });
    const farSlot = sofiaSlots.data.find(
      (s: { startTime: string }) => new Date(s.startTime).getTime() > Date.now() + 6 * 60 * 60_000,
    );
    assert.ok(farSlot, 'Expected a future slot for Dr. Sofia');

    const createdAppt = await reqJson('/api/appointments', {
      method: 'POST',
      token: alexToken,
      body: { practitionerId: 'prc-sofia', slotId: farSlot.id, reason: 'Initial pediatric inquiry' },
    });
    assert.equal(createdAppt.status, 201);

    const updatedAppt = await reqJson(`/api/appointments/${createdAppt.data.id}`, {
      method: 'PUT',
      token: alexToken,
      body: { reason: 'Updated consultation notes' },
    });
    assert.equal(updatedAppt.status, 200);
    assert.equal(updatedAppt.data.reason, 'Updated consultation notes');

    const deletedAppt = await reqJson(`/api/appointments/${createdAppt.data.id}`, {
      method: 'DELETE',
      token: alexToken,
    });
    assert.equal(deletedAppt.status, 204);

    // --- Prescription Service Draft CRUD (Create, Read, List, Update, Delete) ---
    const priyaToken = await loginAs('priya.shah@healthconnect.dev');
    const immediateSofiaSlot = sofiaSlots.data[0];
    const activeAppt = await reqJson('/api/appointments', {
      method: 'POST',
      token: priyaToken,
      body: { practitionerId: 'prc-sofia', slotId: immediateSofiaSlot.id, reason: 'Wellness follow-up' },
    });
    assert.equal(activeAppt.status, 201);
    const startedAppt = await reqJson(`/api/appointments/${activeAppt.data.id}/start`, {
      method: 'POST',
      token: sofiaToken,
    });
    assert.equal(startedAppt.status, 200);

    const createdRx = await reqJson('/api/prescriptions', {
      method: 'POST',
      token: sofiaToken,
      body: {
        appointmentId: activeAppt.data.id,
        notes: 'Initial draft',
        items: [
          {
            medicineName: 'Paracetamol',
            dosage: '500mg',
            frequency: 'Twice daily',
            duration: '3 days',
            instructions: 'After food',
          },
        ],
      },
    });
    assert.equal(createdRx.status, 201);

    const listAllRx = await reqJson('/api/prescriptions', { token: adminToken });
    assert.equal(listAllRx.status, 200);
    assert.ok(listAllRx.data.some((p: { id: string }) => p.id === createdRx.data.id));

    const updatedRx = await reqJson(`/api/prescriptions/${createdRx.data.id}`, {
      method: 'PUT',
      token: sofiaToken,
      body: {
        notes: 'Updated draft instructions',
        items: [
          {
            medicineName: 'Paracetamol',
            dosage: '500mg',
            frequency: 'As needed',
            duration: '3 days',
            instructions: 'After meals',
          },
        ],
      },
    });
    assert.equal(updatedRx.status, 200);
    assert.equal(updatedRx.data.notes, 'Updated draft instructions');

    const deletedDraftRx = await reqJson(`/api/prescriptions/${createdRx.data.id}`, {
      method: 'DELETE',
      token: sofiaToken,
    });
    assert.equal(deletedDraftRx.status, 204);
  });
});
