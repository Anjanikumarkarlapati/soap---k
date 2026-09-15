import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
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
  JOIN_WINDOW_MINUTES,
  Orbit,
  Skeleton,
  SlotPicker,
  StatusBadge,
  TIME_ZONE,
  canJoin,
  fmtDate,
  fmtDateTime,
  fmtLongDate,
  fmtTime,
  greeting,
  isActive,
  minutesBetween,
  useLoad,
  useToast,
} from '../components.jsx';
import { AppointmentCard } from './Appointments.jsx';
import { PrescriptionCard } from './Prescriptions.jsx';

const byStart = (a, b) => new Date(a.startTime) - new Date(b.startTime);
const languages = (p) => (p.languages ? p.languages.split(',').map((l) => l.trim()).filter(Boolean) : []);

/* ---------- dashboard ---------- */

export function PatientDashboard() {
  const { user } = useAuth();
  const appts = useLoad(() => api('/api/appointments/me'));
  const rx = useLoad(() => api('/api/prescriptions/me'));
  const upcoming = (appts.data ?? []).filter(isActive).sort(byStart);
  const next = upcoming[0];

  const alerts = [];
  if (next && canJoin(next)) alerts.push(['success', `Your consultation with ${next.practitionerName} is open. You can join now.`]);
  upcoming
    .filter((a) => a.rescheduled)
    .forEach((a) => alerts.push(['warn', `Your appointment with ${a.practitionerName} was moved to ${fmtDateTime(a.startTime)}.`]));
  (rx.data ?? [])
    .filter((p) => Date.now() - new Date(p.finalizedAt) < 7 * 864e5)
    .slice(0, 2)
    .forEach((p) => alerts.push(['info', `A new prescription from ${p.practitionerName} is ready to view.`]));

  return (
    <>
      <section className="hero">
        <div className="hero-grid">
          <div className="stack" style={{ gap: 22 }}>
            <p className="eyebrow">
              {greeting()}, {user.name.split(' ')[0]}
            </p>
            <h1 className="display">
              Your Care,
              <br />
              On Your Schedule
            </h1>
            <p className="lead" style={{ maxWidth: 480 }}>
              See your next consultation, book with a trusted practitioner and keep your prescriptions in one secure place.
            </p>
            <div className="row">
              <ButtonLink to="/find" size="lg">
                Find a practitioner
              </ButtonLink>
              <ButtonLink to="/appointments" size="lg" variant="secondary">
                My appointments
              </ButtonLink>
            </div>
          </div>
          <NextAppointment state={appts} next={next} />
        </div>
      </section>

      {alerts.length > 0 && (
        <section className="stack" aria-label="Notifications" style={{ marginTop: 20 }}>
          {alerts.map(([type, message]) => (
            <Alert key={message} type={type}>
              {message}
            </Alert>
          ))}
        </section>
      )}

      <section className="section" aria-label="Quick actions">
        <div className="grid grid-4">
          {[
            ['/find', 'Find Practitioner', 'Search by specialty, language and availability.'],
            ['/find', 'Book Appointment', 'Choose a time that works for you.'],
            ['/appointments', 'My Appointments', 'Upcoming, completed and cancelled visits.'],
            ['/prescriptions', 'Prescriptions', 'Finalized prescriptions from your practitioners.'],
          ].map(([to, title, text]) => (
            <Link key={title} to={to} className="card card-link stack" style={{ gap: 10 }}>
              <span className="row spread">
                <span className="h3">{title}</span>
                <span aria-hidden="true">→</span>
              </span>
              <span className="muted">{text}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="section grid grid-2" style={{ alignItems: 'start' }}>
        <div>
          <div className="section-head">
            <h2 className="h2">Upcoming</h2>
            <ButtonLink to="/appointments" variant="ghost" size="sm">
              View all
            </ButtonLink>
          </div>
          {appts.loading ? (
            <Skeleton lines={2} />
          ) : appts.error ? (
            <ErrorState error={appts.error} onRetry={appts.reload} />
          ) : upcoming.length <= 1 ? (
            <EmptyState title="Nothing else scheduled">Your other upcoming appointments will show here.</EmptyState>
          ) : (
            <div className="stack">
              {upcoming.slice(1, 4).map((a) => (
                <AppointmentCard key={a.id} appt={a} role="PATIENT" />
              ))}
            </div>
          )}
        </div>
        <div>
          <div className="section-head">
            <h2 className="h2">Prescriptions</h2>
            <ButtonLink to="/prescriptions" variant="ghost" size="sm">
              View all
            </ButtonLink>
          </div>
          {rx.loading ? (
            <Skeleton lines={2} />
          ) : rx.error ? (
            <ErrorState error={rx.error} onRetry={rx.reload} />
          ) : rx.data.length === 0 ? (
            <EmptyState title="No prescriptions yet">When a practitioner finalizes a prescription after your consultation, it appears here.</EmptyState>
          ) : (
            <div className="stack">
              {rx.data.slice(0, 3).map((p) => (
                <PrescriptionCard key={p.id} p={p} role="PATIENT" />
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}

function NextAppointment({ state, next }) {
  if (state.loading)
    return (
      <div className="card">
        <Skeleton lines={3} height={44} />
      </div>
    );
  if (state.error)
    return (
      <div className="card">
        <ErrorState error={state.error} onRetry={state.reload} />
      </div>
    );
  if (!next)
    return (
      <div className="card stack" style={{ gap: 14, justifyItems: 'start' }}>
        <p className="label">Next appointment</p>
        <h2 className="h2">No upcoming consultations</h2>
        <p className="muted">Once you book, your next appointment and the join button will appear here.</p>
        <ButtonLink to="/find">Book a consultation</ButtonLink>
      </div>
    );
  const join = canJoin(next);
  return (
    <div className="card stack" style={{ gap: 18 }}>
      <div className="row spread">
        <p className="label">Next appointment</p>
        <StatusBadge status={next.status} rescheduled={next.rescheduled} />
      </div>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <Avatar name={next.practitionerName} />
        <div>
          <h2 className="h3">{next.practitionerName}</h2>
          <p className="muted">{next.specialty} · Video consultation</p>
        </div>
      </div>
      <dl className="dl">
        <dt>Date</dt>
        <dd>{fmtLongDate(next.startTime)}</dd>
        <dt>Time</dt>
        <dd>
          {fmtTime(next.startTime)} – {fmtTime(next.endTime)} <span className="hint">({TIME_ZONE})</span>
        </dd>
      </dl>
      <div className="row">
        {join && <ButtonLink to={`/consult/${next.id}`}>{next.status === 'IN_PROGRESS' ? 'Rejoin consultation' : 'Join consultation'}</ButtonLink>}
        <ButtonLink to={`/appointments/${next.id}`} variant={join ? 'secondary' : 'primary'}>
          View details
        </ButtonLink>
      </div>
      {!join && <p className="hint">The consultation room opens {JOIN_WINDOW_MINUTES} minutes before your appointment.</p>}
    </div>
  );
}

/* ---------- discovery ---------- */

export function FindPractitioner() {
  const list = useLoad(() => api('/api/practitioners'));
  const [q, setQ] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [thisWeek, setThisWeek] = useState(false);

  const specialties = useMemo(() => [...new Set((list.data ?? []).map((p) => p.specialty))].sort(), [list.data]);
  const needle = q.trim().toLowerCase();
  const results = (list.data ?? []).filter(
    (p) =>
      (!specialty || p.specialty === specialty) &&
      (!needle || `${p.name} ${p.specialty} ${p.languages ?? ''}`.toLowerCase().includes(needle)) &&
      (!thisWeek || (p.nextAvailable && new Date(p.nextAvailable) - Date.now() < 7 * 864e5)),
  );
  const reset = () => {
    setQ('');
    setSpecialty('');
    setThisWeek(false);
  };

  return (
    <>
      <header className="center-head">
        <p className="eyebrow">Find a practitioner</p>
        <h1 className="h1">
          The right care starts with
          <br />
          the right practitioner.
        </h1>
        <p className="lead muted">Compare verified practitioners and their availability, then book a secure video consultation.</p>
        <form className="search-bar" role="search" onSubmit={(e) => e.preventDefault()}>
          <label className="sr-only" htmlFor="search-q">
            Search practitioners
          </label>
          <input id="search-q" className="input" placeholder="Search by name, specialty or language" value={q} onChange={(e) => setQ(e.target.value)} />
          <label className="sr-only" htmlFor="search-specialty">
            Specialty
          </label>
          <select id="search-specialty" className="select" value={specialty} onChange={(e) => setSpecialty(e.target.value)}>
            <option value="">All specialties</option>
            {specialties.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <label className="checkbox" style={{ padding: '0 10px' }}>
            <input type="checkbox" checked={thisWeek} onChange={(e) => setThisWeek(e.target.checked)} /> Available this week
          </label>
        </form>
      </header>

      {list.loading ? (
        <div className="grid grid-3">
          <Skeleton lines={1} height={320} />
          <Skeleton lines={1} height={320} />
          <Skeleton lines={1} height={320} />
        </div>
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={list.reload} />
      ) : results.length === 0 ? (
        <EmptyState
          title="No practitioners match"
          action={
            <Button variant="secondary" onClick={reset}>
              Reset filters
            </Button>
          }
        >
          {list.data.length === 0 ? 'No practitioners are accepting appointments right now.' : 'Try a different name or specialty, or clear the availability filter.'}
        </EmptyState>
      ) : (
        <>
          <p className="hint" role="status" style={{ marginBottom: 12 }}>
            {results.length} practitioner{results.length === 1 ? '' : 's'} available
          </p>
          <div className="grid grid-3">
            {results.map((p) => (
              <PractitionerCard key={p.id} p={p} />
            ))}
          </div>
        </>
      )}
    </>
  );
}

export function PractitionerCard({ p, preview }) {
  return (
    <article className="pcard">
      <div className="pcard-head">
        <Avatar name={p.name} />
        <div className="stack" style={{ gap: 4 }}>
          {p.verified && (
            <span className="verified">
              <span aria-hidden="true">✓</span> Verified credentials
            </span>
          )}
          <p className="label">{p.specialty || 'Specialty'}</p>
        </div>
      </div>
      <h2 className="h2">{p.name}</h2>
      {p.bio && <p className="muted">{p.bio.length > 150 ? `${p.bio.slice(0, 150)}…` : p.bio}</p>}
      <div className="row" style={{ gap: 6 }}>
        {p.yearsExperience != null && p.yearsExperience !== '' && <span className="chip">{p.yearsExperience} yrs experience</span>}
        {languages(p).map((l) => (
          <span key={l} className="chip">
            {l}
          </span>
        ))}
      </div>
      <hr className="divider" />
      <div className="row spread">
        <div>
          <p className="label">Next opening</p>
          <p>{p.nextAvailable ? fmtDateTime(p.nextAvailable) : 'No open times'}</p>
        </div>
        {!preview && (
          <div className="row" style={{ gap: 6 }}>
            <ButtonLink to={`/practitioners/${p.id}`} variant="ghost" size="sm">
              Profile
            </ButtonLink>
            <ButtonLink to={`/practitioners/${p.id}#book`} size="sm">
              Book
            </ButtonLink>
          </div>
        )}
      </div>
    </article>
  );
}

/* ---------- profile + booking ---------- */

export function PractitionerProfile() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const isPatient = user.role === 'PATIENT';

  const profile = useLoad(() => api(`/api/practitioners/${id}`), [id]);
  const availability = useLoad(
    () =>
      Promise.all([api(`/api/practitioners/${id}/availability`), api(`/api/appointments/booked?practitionerId=${encodeURIComponent(id)}`)]).then(
        ([slots, booked]) => ({ slots, booked }),
      ),
    [id],
  );

  const [selected, setSelected] = useState(null);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [conflict, setConflict] = useState(null);
  const idempotencyKey = useRef(null);

  useEffect(() => {
    if (window.location.hash === '#book' && profile.data) document.getElementById('book')?.scrollIntoView();
  }, [profile.data]);

  const choose = (slot) => {
    setSelected(slot);
    setConflict(null);
    idempotencyKey.current = crypto.randomUUID(); // one key per attempt; retries of the same click reuse it
  };

  const confirm = async () => {
    if (!selected || submitting) return;
    setSubmitting(true);
    setConflict(null);
    try {
      const appt = await api('/api/appointments', {
        method: 'POST',
        body: { practitionerId: id, slotId: selected.id, reason: reason.trim() || null },
        headers: { 'Idempotency-Key': idempotencyKey.current },
      });
      toast('Appointment confirmed.');
      navigate(`/appointments/${appt.id}`, { state: { justBooked: true } });
    } catch (e) {
      setSubmitting(false);
      if (e.status === 409) {
        setConflict(e.message);
        setSelected(null);
        availability.reload();
      } else {
        toast(e.message, 'error');
      }
    }
  };

  if (profile.loading) return <Skeleton lines={3} height={160} />;
  if (profile.error)
    return profile.error.status === 404 ? (
      <EmptyState title="Practitioner not found" action={<ButtonLink to="/find">Back to search</ButtonLink>}>
        This profile may no longer be available.
      </EmptyState>
    ) : (
      <ErrorState error={profile.error} onRetry={profile.reload} />
    );

  const p = profile.data;
  return (
    <>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        {isPatient ? <Link to="/find">Find practitioner</Link> : <Link to="/">Dashboard</Link>} / {p.name}
      </nav>
      <section className="hero hero-soft">
        <div className="hero-grid">
          <div className="row" style={{ gap: 24, alignItems: 'center', flexWrap: 'nowrap' }}>
            <Avatar name={p.name} size="lg" />
            <div className="stack" style={{ gap: 10 }}>
              {p.verified && (
                <span className="verified">
                  <span aria-hidden="true">✓</span> Verified credentials
                </span>
              )}
              <h1 className="h1">{p.name}</h1>
              <p className="lead">{p.specialty}</p>
              <div className="row" style={{ gap: 6 }}>
                {p.yearsExperience != null && <span className="chip">{p.yearsExperience} yrs experience</span>}
                {languages(p).map((l) => (
                  <span key={l} className="chip">
                    {l}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <div style={{ justifySelf: 'end' }}>
            <Orbit size={180} />
          </div>
        </div>
      </section>

      <div className="split" style={{ marginTop: 24 }}>
        <div className="stack" style={{ gap: 24 }}>
          <section className="card stack" style={{ gap: 16 }}>
            <h2 className="h3">About</h2>
            <p className="muted">{p.bio || 'This practitioner has not added a bio yet.'}</p>
            <dl className="dl">
              <dt>Specialty</dt>
              <dd>{p.specialty}</dd>
              <dt>Qualifications</dt>
              <dd>{p.credentials || '—'}</dd>
              <dt>Languages</dt>
              <dd>{p.languages || '—'}</dd>
              <dt>Consultation</dt>
              <dd>Secure video consultation</dd>
            </dl>
          </section>

          {isPatient && (
            <section id="book" className="card stack" style={{ gap: 18, scrollMarginTop: 96 }} aria-labelledby="book-title">
              <div className="stack" style={{ gap: 6 }}>
                <p className="label">Step 1 of 2</p>
                <h2 id="book-title" className="h2">
                  Select a time
                </h2>
              </div>
              {conflict && <Alert type="error">{conflict} The available times have been refreshed.</Alert>}
              {availability.loading && !availability.data ? (
                <Skeleton lines={2} height={56} />
              ) : availability.error ? (
                <ErrorState error={availability.error} onRetry={availability.reload} />
              ) : (
                <SlotPicker slots={availability.data.slots} bookedIds={availability.data.booked} selectedId={selected?.id} onSelect={choose} />
              )}
            </section>
          )}
        </div>

        {isPatient ? (
          <aside className="card sticky stack" style={{ gap: 16 }} aria-labelledby="summary-title">
            <p className="label">Step 2 of 2</p>
            <h2 id="summary-title" className="h3">
              Booking summary
            </h2>
            <dl className="dl">
              <dt>Practitioner</dt>
              <dd>{p.name}</dd>
              <dt>Type</dt>
              <dd>Video consultation</dd>
              <dt>Date</dt>
              <dd>{selected ? fmtLongDate(selected.startTime) : '—'}</dd>
              <dt>Time</dt>
              <dd>{selected ? `${fmtTime(selected.startTime)} – ${fmtTime(selected.endTime)}` : 'Select a time'}</dd>
              <dt>Duration</dt>
              <dd>{selected ? `${minutesBetween(selected.startTime, selected.endTime)} minutes` : '—'}</dd>
            </dl>
            <Field label="Reason for visit (optional)" hint="Share only what your practitioner needs to prepare.">
              {(props) => <textarea {...props} className="textarea" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}
            </Field>
            <Button size="lg" className="btn-block" disabled={!selected} loading={submitting} onClick={confirm}>
              {submitting ? 'Confirming…' : 'Confirm appointment'}
            </Button>
            <p className="hint">Times in {TIME_ZONE}. You can cancel up to 2 hours before the start time.</p>
          </aside>
        ) : (
          <aside className="card card-mint stack">
            <h2 className="h3">Next opening</h2>
            <p>{p.nextAvailable ? `${fmtDate(p.nextAvailable)} at ${fmtTime(p.nextAvailable)}` : 'No open times'}</p>
            <p className="hint">Booking is available to patient accounts.</p>
          </aside>
        )}
      </div>
    </>
  );
}

/* ---------- patient profile ---------- */

export function PatientProfile() {
  const toast = useToast();
  const me = useLoad(() => api('/api/patients/me'));
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (me.data) setForm({ name: me.data.name ?? '', phone: me.data.phone ?? '', dateOfBirth: me.data.dateOfBirth ?? '' });
  }, [me.data]);

  const save = async (e) => {
    e.preventDefault();
    const next = {};
    if (!form.name.trim()) next.name = 'Enter your full name.';
    if (form.phone && !/^[0-9+()\-\s]*$/.test(form.phone)) next.phone = 'Use digits, spaces and + ( ) - only.';
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      const updated = await api('/api/patients/me', {
        method: 'PUT',
        body: { name: form.name.trim(), phone: form.phone.trim() || null, dateOfBirth: form.dateOfBirth || null },
      });
      me.setData(updated);
      toast('Profile updated.');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (me.loading || (!form && !me.error)) return <Skeleton lines={2} height={200} />;
  if (me.error) return <ErrorState error={me.error} onRetry={me.reload} />;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <>
      <header className="section-head" style={{ marginTop: 24 }}>
        <div className="stack" style={{ gap: 8 }}>
          <p className="eyebrow">Profile</p>
          <h1 className="h1">Your details</h1>
        </div>
      </header>
      <div className="split">
        <form className="card stack" style={{ gap: 18 }} onSubmit={save} noValidate>
          <div className="grid grid-2">
            <Field label="Full name" error={errors.name}>
              {(p) => <input {...p} className="input" autoComplete="name" value={form.name} onChange={set('name')} maxLength={100} />}
            </Field>
            <Field label="Email" hint="Managed by your account.">
              {(p) => <input {...p} className="input" value={me.data.email ?? ''} disabled />}
            </Field>
            <Field label="Phone" error={errors.phone}>
              {(p) => <input {...p} className="input" type="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} maxLength={30} />}
            </Field>
            <Field label="Date of birth">
              {(p) => (
                <input {...p} className="input" type="date" max={new Date().toISOString().slice(0, 10)} value={form.dateOfBirth} onChange={set('dateOfBirth')} />
              )}
            </Field>
          </div>
          <div>
            <Button type="submit" loading={saving}>
              Save changes
            </Button>
          </div>
        </form>
        <aside className="card card-mint stack">
          <h2 className="h3">Your privacy</h2>
          <p className="muted">
            Your details are only shared with practitioners you have an appointment with, and only when needed for your care. Every access
            to your record is logged.
          </p>
        </aside>
      </div>
    </>
  );
}
