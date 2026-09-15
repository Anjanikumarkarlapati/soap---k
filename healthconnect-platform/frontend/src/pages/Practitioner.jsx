import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import {
  Alert,
  Avatar,
  Button,
  ButtonLink,
  EmptyState,
  ErrorState,
  Field,
  Skeleton,
  StatusBadge,
  TIME_ZONE,
  canJoin,
  fmtDateTime,
  fmtLongDate,
  fmtTime,
  greeting,
  isToday,
  useLoad,
  useToast,
} from '../components.jsx';
import { AppointmentCard } from './Appointments.jsx';
import { PractitionerCard } from './Patient.jsx';

const byStart = (a, b) => new Date(a.startTime) - new Date(b.startTime);

export function PractitionerDashboard() {
  const { user } = useAuth();
  const appts = useLoad(() => api('/api/appointments/me'));
  const slots = useLoad(() => api(`/api/practitioners/${user.id}/availability`), [user.id]);
  const rx = useLoad(() => api('/api/prescriptions/me'));

  const list = appts.data ?? [];
  const today = list.filter((a) => isToday(a.startTime) && !['CANCELLED', 'FAILED'].includes(a.status)).sort(byStart);
  const inProgress = list.filter((a) => a.status === 'IN_PROGRESS');
  const next = inProgress[0] ?? list.filter((a) => a.status === 'CONFIRMED' && new Date(a.endTime) > Date.now()).sort(byStart)[0];
  const drafts = (rx.data ?? []).filter((p) => p.status === 'DRAFT');

  return (
    <>
      <section className="hero">
        <div className="hero-grid">
          <div className="stack" style={{ gap: 20 }}>
            <p className="eyebrow">
              {greeting()}, {user.name}
            </p>
            <h1 className="display">
              Today's Care,
              <br />
              At a Glance
            </h1>
            <p className="lead">
              {appts.loading ? 'Loading your schedule…' : `You have ${today.length} consultation${today.length === 1 ? '' : 's'} scheduled today.`}
            </p>
            <div className="row">
              <ButtonLink to="/appointments" size="lg">
                View schedule
              </ButtonLink>
              <ButtonLink to="/availability" size="lg" variant="secondary">
                Manage availability
              </ButtonLink>
            </div>
          </div>
          <div className="card stack" style={{ gap: 16 }}>
            <p className="label">Next patient</p>
            {appts.loading ? (
              <Skeleton lines={2} height={44} />
            ) : appts.error ? (
              <ErrorState error={appts.error} onRetry={appts.reload} />
            ) : !next ? (
              <>
                <h2 className="h2">No upcoming consultations</h2>
                <p className="muted">Publish availability so patients can book with you.</p>
              </>
            ) : (
              <>
                <div className="row spread">
                  <div className="row" style={{ flexWrap: 'nowrap' }}>
                    <Avatar name={next.patientName} />
                    <div>
                      <h2 className="h3">{next.patientName}</h2>
                      <p className="muted">
                        {fmtLongDate(next.startTime)} · {fmtTime(next.startTime)}
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={next.status} rescheduled={next.rescheduled} />
                </div>
                <div className="row">
                  {canJoin(next) && <ButtonLink to={`/consult/${next.id}`}>{next.status === 'IN_PROGRESS' ? 'Rejoin consultation' : 'Start consultation'}</ButtonLink>}
                  <ButtonLink to={`/appointments/${next.id}`} variant={canJoin(next) ? 'secondary' : 'primary'}>
                    View appointment
                  </ButtonLink>
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="section grid grid-3" aria-label="Consultation queue">
        {[
          ['Scheduled today', today.filter((a) => a.status === 'CONFIRMED').length],
          ['In progress', inProgress.length],
          ['Completed today', today.filter((a) => a.status === 'COMPLETED').length],
        ].map(([label, value]) => (
          <div key={label} className="card stat">
            <span className="label">{label}</span>
            <span className="stat-value">{appts.loading ? '–' : value}</span>
          </div>
        ))}
      </section>

      <section className="section split">
        <div>
          <div className="section-head">
            <h2 className="h2">Today's timeline</h2>
            <ButtonLink to="/consultations" variant="ghost" size="sm">
              All consultations
            </ButtonLink>
          </div>
          {appts.loading ? (
            <Skeleton lines={3} />
          ) : today.length === 0 ? (
            <EmptyState title="No consultations today">Appointments booked for today will appear here in time order.</EmptyState>
          ) : (
            <div className="stack">
              {today.map((a) => (
                <AppointmentCard key={a.id} appt={a} role="PRACTITIONER" />
              ))}
            </div>
          )}
        </div>
        <aside className="stack" style={{ gap: 16 }}>
          <section className="card card-mint stack" style={{ gap: 10 }}>
            <h2 className="h3">Availability</h2>
            {slots.loading ? (
              <Skeleton lines={1} height={44} />
            ) : slots.error ? (
              <ErrorState error={slots.error} onRetry={slots.reload} />
            ) : (
              <>
                <span className="stat-value">{slots.data.length}</span>
                <p className="muted">upcoming slots published</p>
                {slots.data[0] && <p className="hint">Next: {fmtDateTime(slots.data[0].startTime)}</p>}
              </>
            )}
            <div>
              <ButtonLink to="/availability" variant="secondary" size="sm">
                Manage availability
              </ButtonLink>
            </div>
          </section>
          <section className="card stack" style={{ gap: 10 }}>
            <h2 className="h3">Drafts awaiting finalization</h2>
            {rx.loading ? (
              <Skeleton lines={1} height={44} />
            ) : drafts.length === 0 ? (
              <p className="muted">All prescriptions are finalized.</p>
            ) : (
              drafts.slice(0, 4).map((p) => (
                <Link key={p.id} to={`/prescriptions/${p.id}/edit`} className="row spread card-link" style={{ padding: '10px 12px', borderRadius: 12 }}>
                  <span>{p.patientName}</span>
                  <StatusBadge status="DRAFT" />
                </Link>
              ))
            )}
            <div>
              <ButtonLink to="/prescriptions" variant="ghost" size="sm">
                All prescriptions
              </ButtonLink>
            </div>
          </section>
        </aside>
      </section>
    </>
  );
}

const ms = (d) => new Date(d).getTime();

export function Availability() {
  const { user } = useAuth();
  const toast = useToast();
  const remote = useLoad(
    () =>
      Promise.all([
        api(`/api/practitioners/${user.id}/availability`),
        api(`/api/appointments/booked?practitionerId=${encodeURIComponent(user.id)}`),
      ]).then(([slots, booked]) => ({ slots, booked })),
    [user.id],
  );
  const [slots, setSlots] = useState(null);
  const tomorrow = new Date(Date.now() + 864e5).toLocaleDateString('en-CA');
  const [gen, setGen] = useState({ date: tomorrow, from: '09:00', to: '12:00', minutes: '30' });
  const [genError, setGenError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (remote.data) setSlots(remote.data.slots);
  }, [remote.data]);

  const booked = useMemo(() => new Set(remote.data?.booked ?? []), [remote.data]);
  const signature = (list) => list.map((s) => `${ms(s.startTime)}-${ms(s.endTime)}`).join('|');
  const dirty = slots && remote.data && signature(slots) !== signature(remote.data.slots);

  const groups = useMemo(() => {
    const map = new Map();
    (slots ?? []).forEach((s) => {
      const key = new Date(s.startTime).toDateString();
      map.set(key, [...(map.get(key) ?? []), s]);
    });
    return [...map.values()];
  }, [slots]);

  const add = (e) => {
    e.preventDefault();
    setGenError(null);
    const start = new Date(`${gen.date}T${gen.from}`).getTime();
    const end = new Date(`${gen.date}T${gen.to}`).getTime();
    const step = Number(gen.minutes) * 60000;
    if (!gen.date || Number.isNaN(start) || Number.isNaN(end)) return setGenError('Choose a date and times.');
    if (end <= start) return setGenError('End time must be after start time.');
    const created = [];
    for (let t = start; t + step <= end; t += step) {
      if (t > Date.now()) created.push({ startTime: new Date(t).toISOString(), endTime: new Date(t + step).toISOString() });
    }
    const fresh = created.filter((c) => !slots.some((s) => ms(c.startTime) < ms(s.endTime) && ms(c.endTime) > ms(s.startTime)));
    if (created.length === 0) return setGenError('No future slots fit in that range.');
    if (fresh.length === 0) return setGenError('Those times overlap slots you already have.');
    setSlots([...slots, ...fresh].sort(byStart));
    toast(`${fresh.length} slot${fresh.length === 1 ? '' : 's'} added. Publish to make them bookable.`, 'info');
  };

  const publish = async () => {
    setSaving(true);
    setError(null);
    try {
      const result = await api(`/api/practitioners/${user.id}/availability`, {
        method: 'PUT',
        body: { slots: slots.map(({ startTime, endTime }) => ({ startTime, endTime })) },
      });
      remote.setData((d) => ({ ...d, slots: result }));
      toast('Availability published.');
    } catch (e) {
      setError(e.message);
      if (e.status === 409) remote.reload();
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <header className="section-head" style={{ marginTop: 24 }}>
        <div className="stack" style={{ gap: 8 }}>
          <p className="eyebrow">Practice</p>
          <h1 className="h1">Availability</h1>
        </div>
      </header>
      {remote.loading && !slots ? (
        <Skeleton lines={3} />
      ) : remote.error ? (
        <ErrorState error={remote.error} onRetry={remote.reload} />
      ) : (
        <div className="split">
          <div className="stack" style={{ gap: 16 }}>
            {dirty && <Alert type="warn">You have unpublished changes. Patients can't see them until you publish.</Alert>}
            {error && <Alert type="error">{error}</Alert>}
            {groups.length === 0 ? (
              <EmptyState title="No availability published">Add time slots so patients can book consultations with you.</EmptyState>
            ) : (
              groups.map((day) => (
                <section key={day[0].startTime} className="card stack" style={{ gap: 14 }}>
                  <div className="row spread">
                    <h2 className="h3">{fmtLongDate(day[0].startTime)}</h2>
                    <span className="hint">
                      {day.length} slot{day.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    {day.map((s) => {
                      const isBooked = s.id && booked.has(s.id);
                      return (
                        <span key={`${s.startTime}`} className={`chip mono${isBooked ? ' chip-booked' : ''}${s.id ? '' : ' chip-new'}`}>
                          {fmtTime(s.startTime)}–{fmtTime(s.endTime)}
                          {isBooked ? (
                            <span> · Booked</span>
                          ) : (
                            <button type="button" className="chip-x" aria-label={`Remove ${fmtTime(s.startTime)} slot`} onClick={() => setSlots(slots.filter((x) => x !== s))}>
                              ×
                            </button>
                          )}
                        </span>
                      );
                    })}
                  </div>
                </section>
              ))
            )}
          </div>
          <aside className="card sticky stack" style={{ gap: 16 }}>
            <h2 className="h3">Add time slots</h2>
            <form className="stack" style={{ gap: 14 }} onSubmit={add} noValidate>
              <Field label="Date">
                {(p) => <input {...p} type="date" className="input" min={new Date().toLocaleDateString('en-CA')} value={gen.date} onChange={(e) => setGen({ ...gen, date: e.target.value })} />}
              </Field>
              <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <Field label="From">
                  {(p) => <input {...p} type="time" className="input" value={gen.from} onChange={(e) => setGen({ ...gen, from: e.target.value })} />}
                </Field>
                <Field label="To">
                  {(p) => <input {...p} type="time" className="input" value={gen.to} onChange={(e) => setGen({ ...gen, to: e.target.value })} />}
                </Field>
              </div>
              <Field label="Slot length">
                {(p) => (
                  <select {...p} className="select" value={gen.minutes} onChange={(e) => setGen({ ...gen, minutes: e.target.value })}>
                    {['15', '20', '30', '45', '60'].map((m) => (
                      <option key={m} value={m}>
                        {m} minutes
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              {genError && (
                <p className="field-error" role="alert">
                  {genError}
                </p>
              )}
              <Button type="submit" variant="secondary">
                Add slots
              </Button>
            </form>
            <hr className="divider" />
            <Button size="lg" className="btn-block" loading={saving} disabled={!dirty} onClick={publish}>
              Publish availability
            </Button>
            <p className="hint">
              Booked slots are locked. Dashed slots are new. Times in {TIME_ZONE}.
            </p>
          </aside>
        </div>
      )}
    </>
  );
}

export function PractitionerProfileEdit() {
  const { user } = useAuth();
  const toast = useToast();
  const profile = useLoad(() => api(`/api/practitioners/${user.id}`).catch((e) => (e.status === 404 ? null : Promise.reject(e))), [user.id]);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile.loading || profile.error) return;
    const p = profile.data;
    setForm({
      name: p?.name ?? user.name,
      specialty: p?.specialty ?? '',
      credentials: p?.credentials ?? '',
      bio: p?.bio ?? '',
      languages: p?.languages ?? '',
      yearsExperience: p?.yearsExperience ?? '',
    });
  }, [profile.loading]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (e) => {
    e.preventDefault();
    const next = {};
    if (!form.name.trim()) next.name = 'Enter your name.';
    if (!form.specialty.trim()) next.specialty = 'Enter your specialty.';
    const years = form.yearsExperience === '' ? null : Number(form.yearsExperience);
    if (years != null && (!Number.isInteger(years) || years < 0 || years > 70)) next.yearsExperience = 'Enter a whole number between 0 and 70.';
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      const body = { ...form, name: form.name.trim(), specialty: form.specialty.trim(), yearsExperience: years };
      const saved = profile.data
        ? await api(`/api/practitioners/${user.id}`, { method: 'PUT', body })
        : await api('/api/practitioners', { method: 'POST', body });
      profile.setData(saved);
      toast(profile.data ? 'Profile updated.' : 'Profile created. Patients can now find you.');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (profile.loading || (!form && !profile.error)) return <Skeleton lines={2} height={220} />;
  if (profile.error) return <ErrorState error={profile.error} onRetry={profile.reload} />;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <>
      <header className="section-head" style={{ marginTop: 24 }}>
        <div className="stack" style={{ gap: 8 }}>
          <p className="eyebrow">Profile</p>
          <h1 className="h1">Your practitioner profile</h1>
        </div>
      </header>
      {!profile.data && (
        <div style={{ marginBottom: 16 }}>
          <Alert type="info">Create your profile so patients can find and book you.</Alert>
        </div>
      )}
      <div className="split">
        <form className="card stack" style={{ gap: 18 }} onSubmit={save} noValidate>
          <div className="grid grid-2">
            <Field label="Display name" error={errors.name}>
              {(p) => <input {...p} className="input" value={form.name} onChange={set('name')} maxLength={100} />}
            </Field>
            <Field label="Specialty" error={errors.specialty}>
              {(p) => <input {...p} className="input" value={form.specialty} onChange={set('specialty')} maxLength={80} placeholder="e.g. General Medicine" />}
            </Field>
            <Field label="Qualifications">
              {(p) => <input {...p} className="input" value={form.credentials} onChange={set('credentials')} maxLength={200} />}
            </Field>
            <Field label="Years of experience" error={errors.yearsExperience}>
              {(p) => <input {...p} className="input" type="number" min={0} max={70} value={form.yearsExperience} onChange={set('yearsExperience')} />}
            </Field>
          </div>
          <Field label="Languages" hint="Separate with commas, e.g. English, Hindi">
            {(p) => <input {...p} className="input" value={form.languages} onChange={set('languages')} maxLength={200} />}
          </Field>
          <Field label="About you" hint="Describe your approach to care. Avoid promotional or clinical outcome claims.">
            {(p) => <textarea {...p} className="textarea" rows={5} value={form.bio} onChange={set('bio')} maxLength={2000} />}
          </Field>
          <div>
            <Button type="submit" loading={saving}>
              {profile.data ? 'Save changes' : 'Create profile'}
            </Button>
          </div>
        </form>
        <aside className="stack sticky" style={{ gap: 12 }}>
          <p className="label">Preview</p>
          <PractitionerCard preview p={{ ...form, id: user.id, verified: profile.data?.verified, nextAvailable: profile.data?.nextAvailable }} />
          <p className="hint">The verified badge is added by HealthConnect after credential review.</p>
        </aside>
      </div>
    </>
  );
}
