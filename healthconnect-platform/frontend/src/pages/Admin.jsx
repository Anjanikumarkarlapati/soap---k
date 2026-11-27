import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import {
  Alert,
  Avatar,
  Button,
  ButtonLink,
  ConfirmDialog,
  DataTable,
  ErrorState,
  Field,
  Modal,
  Skeleton,
  StatusBadge,
  fmtDate,
  fmtDateTime,
  isToday,
  useLoad,
  useToast,
} from '../components.jsx';
import { CancelDialog } from './Appointments.jsx';

const maskPhone = (phone) => (phone ? `•••• ${phone.replace(/\D/g, '').slice(-4)}` : '—');

function PageHead({ eyebrow, title, children }) {
  return (
    <header className="section-head" style={{ marginTop: 24 }}>
      <div className="stack" style={{ gap: 8 }}>
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="h1">{title}</h1>
      </div>
      {children}
    </header>
  );
}

function Loaded({ state, children, height = 64 }) {
  if (state.loading) return <Skeleton lines={4} height={height} />;
  if (state.error) return <ErrorState error={state.error} onRetry={state.reload} />;
  return children(state.data);
}

function ServiceList({ status }) {
  return (
    <Loaded state={status} height={40}>
      {(data) => (
        <ul className="stack" style={{ listStyle: 'none', margin: 0, padding: 0, gap: 10 }}>
          <li className="row spread">
            <span>API gateway</span>
            <StatusBadge status={data.gateway} />
          </li>
          {data.services.map((s) => (
            <li key={s.name} className="row spread">
              <span>
                {s.name} <span className="hint">· {s.instances} instance{s.instances === 1 ? '' : 's'}</span>
              </span>
              <StatusBadge status={s.status} />
            </li>
          ))}
        </ul>
      )}
    </Loaded>
  );
}

function AppointmentTable({ rows, onCancel }) {
  return (
    <DataTable
      caption="Appointments"
      rows={rows}
      empty="No appointments match."
      columns={[
        { key: 'when', label: 'When', render: (a) => <span className="mono">{fmtDateTime(a.startTime)}</span> },
        { key: 'patientName', label: 'Patient' },
        { key: 'practitionerName', label: 'Practitioner' },
        { key: 'specialty', label: 'Specialty' },
        { key: 'status', label: 'Status', render: (a) => <StatusBadge status={a.status} rescheduled={a.rescheduled} /> },
        {
          key: 'actions',
          label: <span className="sr-only">Actions</span>,
          render: (a) => (
            <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
              <ButtonLink size="sm" variant="ghost" to={`/appointments/${a.id}`}>
                View
              </ButtonLink>
              {onCancel && a.status === 'CONFIRMED' && (
                <Button size="sm" variant="ghost" onClick={() => onCancel(a)}>
                  Cancel
                </Button>
              )}
            </div>
          ),
        },
      ]}
    />
  );
}

export function AdminDashboard() {
  const patients = useLoad(() => api('/api/patients'));
  const practitioners = useLoad(() => api('/api/practitioners?all=true'));
  const appts = useLoad(() => api('/api/appointments'));
  const status = useLoad(() => api('/api/system/status'));
  const list = appts.data ?? [];

  const stats = [
    ['Patients', patients, (d) => d.length, '/admin/patients'],
    ['Active practitioners', practitioners, (d) => d.filter((p) => p.status === 'ACTIVE').length, '/admin/practitioners'],
    ['Consultations today', appts, (d) => d.filter((a) => isToday(a.startTime)).length, '/admin/appointments'],
    ['Cancellations', appts, (d) => d.filter((a) => a.status === 'CANCELLED').length, '/admin/appointments'],
  ];

  return (
    <>
      <section className="hero">
        <div className="hero-grid">
          <div className="stack" style={{ gap: 20 }}>
            <p className="eyebrow">Operations</p>
            <h1 className="display">
              Platform Health,
              <br />
              In One View
            </h1>
            <p className="lead">Monitor providers, patients and consultations across HealthConnect.</p>
          </div>
          <section className="card stack" style={{ gap: 14 }} aria-labelledby="svc-title">
            <div className="row spread">
              <h2 id="svc-title" className="h3">
                System status
              </h2>
              <ButtonLink to="/admin/system" size="sm" variant="ghost">
                Details
              </ButtonLink>
            </div>
            <ServiceList status={status} />
          </section>
        </div>
      </section>

      <section className="section grid grid-4" aria-label="Key metrics">
        {stats.map(([label, state, pick, to]) => (
          <Link key={label} to={to} className="card card-link stat">
            <span className="label">{label}</span>
            <span className="stat-value">{state.loading ? '–' : state.error ? '!' : pick(state.data)}</span>
          </Link>
        ))}
      </section>

      <section className="section">
        <div className="section-head">
          <h2 className="h2">Appointment states</h2>
        </div>
        <div className="grid grid-4">
          {['CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'].map((s) => (
            <div key={s} className="card stack" style={{ gap: 12 }}>
              <div>
                <StatusBadge status={s} />
              </div>
              <span className="stat-value">{appts.loading ? '–' : list.filter((a) => a.status === s).length}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2 className="h2">Recent appointments</h2>
          <ButtonLink to="/admin/appointments" variant="ghost" size="sm">
            View all
          </ButtonLink>
        </div>
        <Loaded state={appts}>{(d) => <AppointmentTable rows={d.slice(0, 6)} />}</Loaded>
      </section>
    </>
  );
}

export function AdminPatients() {
  const list = useLoad(() => api('/api/patients'));
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  return (
    <>
      <PageHead eyebrow="Administration" title="Patients">
        <label className="sr-only" htmlFor="patient-q">
          Search patients
        </label>
        <input id="patient-q" className="input" style={{ maxWidth: 320 }} placeholder="Search by name or email" value={q} onChange={(e) => setQ(e.target.value)} />
      </PageHead>
      <p className="hint" style={{ marginBottom: 12 }}>
        Contact details are masked. Clinical records are never shown here.
      </p>
      <Loaded state={list}>
        {(data) => (
          <DataTable
            caption="Patients"
            rows={data.filter((p) => !needle || `${p.name} ${p.email}`.toLowerCase().includes(needle))}
            empty="No patients match your search."
            columns={[
              {
                key: 'name',
                label: 'Patient',
                render: (p) => (
                  <span className="row" style={{ flexWrap: 'nowrap', gap: 10 }}>
                    <Avatar id={p.id} name={p.name} size="sm" />
                    {p.name}
                  </span>
                ),
              },
              { key: 'email', label: 'Email' },
              { key: 'phone', label: 'Phone', render: (p) => <span className="mono">{maskPhone(p.phone)}</span> },
              { key: 'status', label: 'Status', render: (p) => <StatusBadge status={p.status} /> },
              { key: 'createdAt', label: 'Joined', render: (p) => fmtDate(p.createdAt) },
            ]}
          />
        )}
      </Loaded>
    </>
  );
}

export function AdminPractitioners() {
  const toast = useToast();
  const list = useLoad(() => api('/api/practitioners?all=true'));
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);

  const deactivate = async () => {
    setBusy(true);
    try {
      await api(`/api/practitioners/${target.id}`, { method: 'DELETE' });
      list.setData((d) => d.map((p) => (p.id === target.id ? { ...p, status: 'INACTIVE' } : p)));
      toast(`${target.name} was deactivated and removed from search.`);
      setTarget(null);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead eyebrow="Administration" title="Practitioners">
        <Button onClick={() => setAdding(true)}>Add practitioner</Button>
      </PageHead>
      <Loaded state={list}>
        {(data) => (
          <DataTable
            caption="Practitioners"
            rows={data}
            columns={[
              {
                key: 'name',
                label: 'Practitioner',
                render: (p) => (
                  <span className="row" style={{ flexWrap: 'nowrap', gap: 10 }}>
                    <Avatar id={p.id} name={p.name} size="sm" />
                    <span className="stack" style={{ gap: 2 }}>
                      <span>{p.name}</span>
                      <span className="hint">{p.specialty}</span>
                    </span>
                  </span>
                ),
              },
              { key: 'credentials', label: 'Qualifications', render: (p) => p.credentials || '—' },
              { key: 'verified', label: 'Verification', render: (p) => (p.verified ? '✓ Verified' : 'Not verified') },
              { key: 'nextAvailable', label: 'Next opening', render: (p) => (p.nextAvailable ? fmtDateTime(p.nextAvailable) : '—') },
              { key: 'status', label: 'Status', render: (p) => <StatusBadge status={p.status} /> },
              {
                key: 'actions',
                label: <span className="sr-only">Actions</span>,
                render: (p) => (
                  <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                    <ButtonLink size="sm" variant="ghost" to={`/practitioners/${p.id}`}>
                      Profile
                    </ButtonLink>
                    {p.status === 'ACTIVE' && (
                      <Button size="sm" variant="ghost" onClick={() => setTarget(p)}>
                        Deactivate
                      </Button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        )}
      </Loaded>
      <ConfirmDialog
        open={!!target}
        title={`Deactivate ${target?.name ?? ''}?`}
        confirmLabel="Deactivate"
        danger
        loading={busy}
        onConfirm={deactivate}
        onCancel={() => setTarget(null)}
      >
        They will no longer appear in search or accept new bookings. Existing appointments are not cancelled automatically.
      </ConfirmDialog>
      <AddPractitionerDialog open={adding} onClose={() => setAdding(false)} onCreated={(p) => list.setData((d) => [...d, p])} />
    </>
  );
}

function AddPractitionerDialog({ open, onClose, onCreated }) {
  const toast = useToast();
  const blank = { name: '', email: '', password: '', specialty: '', credentials: '', verified: false };
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(blank);
      setErrors({});
      setError(null);
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const submit = async () => {
    const next = {};
    if (!form.name.trim()) next.name = 'Required';
    if (!/^\S+@\S+\.\S+$/.test(form.email)) next.email = 'Enter a valid email.';
    if (form.password.length < 8) next.password = 'At least 8 characters.';
    if (!form.specialty.trim()) next.specialty = 'Required';
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    setError(null);
    let account;
    try {
      account = await api('/api/auth/users', {
        method: 'POST',
        body: { name: form.name.trim(), email: form.email.trim(), password: form.password, role: 'PRACTITIONER' },
      });
    } catch (e) {
      setError(e.message);
      setSaving(false);
      return;
    }
    try {
      const profile = await api('/api/practitioners', {
        method: 'POST',
        body: { userId: account.id, name: account.name, specialty: form.specialty.trim(), credentials: form.credentials.trim() || null, verified: form.verified },
      });
      onCreated(profile);
      toast(`${profile.name} was added.`);
      onClose();
    } catch (e) {
      setError(`The account was created, but the profile could not be saved (${e.message}). The practitioner can complete it after signing in.`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Add practitioner"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={submit} loading={saving}>
            Create account
          </Button>
        </>
      }
    >
      {error && <Alert type="error">{error}</Alert>}
      <Field label="Full name" error={errors.name}>
        {(p) => <input {...p} className="input" value={form.name} onChange={set('name')} placeholder="Dr. Jane Doe" />}
      </Field>
      <Field label="Work email" error={errors.email}>
        {(p) => <input {...p} className="input" type="email" value={form.email} onChange={set('email')} />}
      </Field>
      <Field label="Temporary password" error={errors.password} hint="Share securely; ask them to change it after first sign-in.">
        {(p) => <input {...p} className="input" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />}
      </Field>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <Field label="Specialty" error={errors.specialty}>
          {(p) => <input {...p} className="input" value={form.specialty} onChange={set('specialty')} />}
        </Field>
        <Field label="Qualifications">
          {(p) => <input {...p} className="input" value={form.credentials} onChange={set('credentials')} />}
        </Field>
      </div>
      <label className="checkbox">
        <input type="checkbox" checked={form.verified} onChange={set('verified')} /> Credentials have been verified
      </label>
    </Modal>
  );
}

export function AdminAppointments() {
  const [status, setStatus] = useState('');
  const list = useLoad(() => api(`/api/appointments${status ? `?status=${status}` : ''}`), [status]);
  const [cancelling, setCancelling] = useState(null);

  return (
    <>
      <PageHead eyebrow="Administration" title="Appointments">
        <div className="row" style={{ gap: 8 }}>
          <label htmlFor="status-filter" className="label">
            Status
          </label>
          <select id="status-filter" className="select" style={{ width: 200 }} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {['CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'FAILED'].map((s) => (
              <option key={s} value={s}>
                {s.replace('_', ' ').toLowerCase()}
              </option>
            ))}
          </select>
        </div>
      </PageHead>
      <Loaded state={list}>{(data) => <AppointmentTable rows={data} onCancel={setCancelling} />}</Loaded>
      <CancelDialog appt={cancelling} onClose={() => setCancelling(null)} onDone={(u) => list.setData((d) => d.map((a) => (a.id === u.id ? u : a)))} />
    </>
  );
}

export function AdminSystem() {
  const { user } = useAuth();
  const toast = useToast();
  const status = useLoad(() => api('/api/system/status'));
  const users = useLoad(() => api('/api/auth/users'));
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => api('/api/system/status').then(status.setData, () => {}), 30000);
    return () => clearInterval(timer);
  }, [status.setData]);

  const toggle = async () => {
    setBusy(true);
    try {
      const updated = await api(`/api/auth/users/${target.id}/active?value=${!target.active}`, { method: 'PUT' });
      users.setData((d) => d.map((u) => (u.id === updated.id ? updated : u)));
      toast(`${updated.name} was ${updated.active ? 'reactivated' : 'deactivated'}.`);
      setTarget(null);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead eyebrow="Administration" title="System">
        <Button variant="secondary" onClick={status.reload}>
          Refresh status
        </Button>
      </PageHead>
      <div className="grid grid-2" style={{ alignItems: 'start' }}>
        <section className="card stack" style={{ gap: 16 }}>
          <h2 className="h3">Service availability</h2>
          <ServiceList status={status} />
          <p className="hint">Instances are discovered automatically; unhealthy instances are removed from traffic.</p>
        </section>
        <section className="card card-mint stack" style={{ gap: 10 }}>
          <h2 className="h3">Security &amp; audit</h2>
          <p className="muted">
            Access to patient, appointment and prescription records is written to the audit log with the acting user and a request
            correlation ID. Record contents, passwords and tokens are never logged.
          </p>
        </section>
      </div>
      <section className="section">
        <div className="section-head">
          <h2 className="h2">Accounts</h2>
        </div>
        <Loaded state={users}>
          {(data) => (
            <DataTable
              caption="User accounts"
              rows={data}
              columns={[
                { key: 'name', label: 'Name' },
                { key: 'email', label: 'Email' },
                { key: 'role', label: 'Role', render: (u) => u.role.charAt(0) + u.role.slice(1).toLowerCase() },
                { key: 'active', label: 'Status', render: (u) => <StatusBadge status={u.active ? 'ACTIVE' : 'INACTIVE'} /> },
                {
                  key: 'actions',
                  label: <span className="sr-only">Actions</span>,
                  render: (u) =>
                    u.id !== user.id && (
                      <Button size="sm" variant="ghost" onClick={() => setTarget(u)}>
                        {u.active ? 'Deactivate' : 'Reactivate'}
                      </Button>
                    ),
                },
              ]}
            />
          )}
        </Loaded>
      </section>
      <ConfirmDialog
        open={!!target}
        title={`${target?.active ? 'Deactivate' : 'Reactivate'} ${target?.name ?? ''}?`}
        confirmLabel={target?.active ? 'Deactivate' : 'Reactivate'}
        danger={target?.active}
        loading={busy}
        onConfirm={toggle}
        onCancel={() => setTarget(null)}
      >
        {target?.active ? 'They will not be able to sign in. Their existing sessions end when their token expires.' : 'They will be able to sign in again.'}
      </ConfirmDialog>
    </>
  );
}
