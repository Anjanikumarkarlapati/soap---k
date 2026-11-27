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
import PatientHealthMetrics from '../components/PatientHealthMetrics.jsx';
import NextAppointmentDeck from '../components/NextAppointmentDeck.jsx';
import { CLINIC_IMAGES, INDIA_CONTACT } from '../indiaConfig.js';
import {
  APPOINTMENT_FILTER_OPTIONS,
  LAB_REPORTS_LOG,
  PRE_VISIT_CHECKLIST,
  QUICK_ACTIONS,
  buildPatientCareSnapshot,
  filterPrescriptions,
  filterUpcomingAppointments,
  getDemoPatientProfile,
} from '../patientDashboardData.ts';

const byStart = (a, b) => new Date(a.startTime) - new Date(b.startTime);
const languages = (p) => (p.languages ? p.languages.split(',').map((l) => l.trim()).filter(Boolean) : []);

/* ---------- dashboard ---------- */

export function PatientDashboard() {
  const { user } = useAuth();
  const appts = useLoad(() => api('/api/appointments/me'));
  const rx = useLoad(() => api('/api/prescriptions/me'));

  const [apptFilter, setApptFilter] = useState('all');
  const [apptQuery, setApptQuery] = useState('');
  const [rxQuery, setRxQuery] = useState('');
  const [checkedPrep, setCheckedPrep] = useState(() =>
    Object.fromEntries(PRE_VISIT_CHECKLIST.map((item) => [item.id, item.defaultDone])),
  );

  const upcoming = useMemo(() => (appts.data ?? []).filter(isActive).sort(byStart), [appts.data]);
  const next = upcoming[0];

  const filteredUpcoming = useMemo(
    () => filterUpcomingAppointments(upcoming, apptFilter, apptQuery),
    [upcoming, apptFilter, apptQuery],
  );
  const filteredPrescriptions = useMemo(
    () => filterPrescriptions(rx.data ?? [], rxQuery),
    [rx.data, rxQuery],
  );

  const completedPrepCount = Object.values(checkedPrep).filter(Boolean).length;
  const togglePrep = (id) => setCheckedPrep((prev) => ({ ...prev, [id]: !prev[id] }));

  const alerts = [];
  if (next && canJoin(next)) alerts.push(['success', `Your consultation with ${next.practitionerName} is open. You can join now.`]);
  upcoming
    .filter((a) => a.rescheduled)
    .forEach((a) => alerts.push(['warn', `Your appointment with ${a.practitionerName} was moved to ${fmtDateTime(a.startTime)}.`]));
  (rx.data ?? [])
    .filter((p) => p.finalizedAt && Date.now() - new Date(p.finalizedAt) < 7 * 864e5)
    .slice(0, 2)
    .forEach((p) => alerts.push(['info', `A new prescription from ${p.practitionerName} is ready to view.`]));

  return (
    <>
      <section className="hero">
        <div className="hero-grid">
          <div className="stack" style={{ gap: 20 }}>
            <p className="eyebrow">
              {greeting()}, {user.name.split(' ')[0]}
            </p>
            <h1 className="display">
              Your Care,
              <br />
              On Your Schedule
            </h1>
            <p className="lead" style={{ maxWidth: 490 }}>
              Review upcoming video consultations, inspect finalized digital prescriptions, and track your preventive care in one secure clinical view.
            </p>
            <div className="row">
              <ButtonLink to="/find" size="lg">
                Find a practitioner
              </ButtonLink>
              <ButtonLink to="/appointments" size="lg" variant="secondary">
                My appointments
              </ButtonLink>
            </div>
            <dl className="care-snapshot" aria-label="Patient care summary">
              {buildPatientCareSnapshot(user).map((item) => (
                <div key={item.label} className="care-snapshot-item">
                  <dt className="label">{item.label}</dt>
                  <dd className={item.mono ? 'mono' : ''}>{item.value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <NextAppointmentDeck state={appts} upcoming={upcoming} />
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
        <div className="grid grid-5">
          {QUICK_ACTIONS.map((action) => (
            <Link key={action.title} to={action.to} className="card card-link stack" style={{ gap: 10 }}>
              <span className="row spread" style={{ flexWrap: 'nowrap' }}>
                <span className="h3">{action.title}</span>
                <span aria-hidden="true">→</span>
              </span>
              <span className="muted">{action.description}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="section" aria-labelledby="upcoming-heading">
        <div className="section-head">
          <div className="stack" style={{ gap: 4 }}>
            <p className="eyebrow">Appointments</p>
            <h2 id="upcoming-heading" className="h2">
              Upcoming consultations
              {appts.data && <span className="count-inline mono"> · {upcoming.length} scheduled</span>}
            </h2>
          </div>
          <ButtonLink to="/appointments" variant="ghost" size="sm">
            Manage all
          </ButtonLink>
        </div>

        <div className="dashboard-toolbar">
          <div className="tabs" role="group" aria-label="Filter upcoming appointments" style={{ marginBottom: 0 }}>
            {APPOINTMENT_FILTER_OPTIONS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                className="tab"
                aria-pressed={apptFilter === key}
                onClick={() => setApptFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="toolbar-search">
            <label className="sr-only" htmlFor="dash-appt-search">
              Search upcoming appointments
            </label>
            <input
              id="dash-appt-search"
              className="input"
              placeholder="Search practitioner, specialty, or reason"
              value={apptQuery}
              onChange={(e) => setApptQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="dashboard-split">
          <div>
            {appts.loading ? (
              <Skeleton lines={4} height={88} />
            ) : appts.error ? (
              <ErrorState error={appts.error} onRetry={appts.reload} />
            ) : upcoming.length === 0 ? (
              <EmptyState
                title="No upcoming appointments"
                action={<ButtonLink to="/find">Book a consultation</ButtonLink>}
              >
                Once you schedule a visit with a specialist, your upcoming consultations will appear here.
              </EmptyState>
            ) : filteredUpcoming.length === 0 ? (
              <EmptyState
                title="No consultations match this filter"
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setApptFilter('all');
                      setApptQuery('');
                    }}
                  >
                    Clear filters
                  </Button>
                }
              >
                Try switching categories or clearing your search query.
              </EmptyState>
            ) : (
              <div className="stack">
                {filteredUpcoming.map((a) => (
                  <AppointmentCard key={a.id} appt={a} role="PATIENT" />
                ))}
              </div>
            )}
          </div>

          <aside className="card stack" style={{ gap: 16, alignContent: 'start' }} aria-labelledby="prep-title">
            <div className="row spread" style={{ alignItems: 'baseline' }}>
              <h3 id="prep-title" className="h3">
                Pre-visit checklist
              </h3>
              <span className="hint mono">
                {completedPrepCount}/{PRE_VISIT_CHECKLIST.length} ready
              </span>
            </div>
            <p className="muted" style={{ fontSize: 14 }}>
              Quick preparation steps before joining your encrypted video room.
            </p>
            <ul className="checklist">
              {PRE_VISIT_CHECKLIST.map((step) => {
                const done = Boolean(checkedPrep[step.id]);
                return (
                  <li key={step.id} className={`checklist-item${done ? ' is-done' : ''}`}>
                    <label className="checklist-label">
                      <input
                        type="checkbox"
                        checked={done}
                        onChange={() => togglePrep(step.id)}
                      />
                      <span className="stack" style={{ gap: 2 }}>
                        <span className="checklist-title">{step.title}</span>
                        <span className="hint">{step.detail}</span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </aside>
        </div>
      </section>

      <section className="section" aria-labelledby="prescriptions-heading">
        <div className="section-head">
          <div className="stack" style={{ gap: 4 }}>
            <p className="eyebrow">Digital prescriptions</p>
            <h2 id="prescriptions-heading" className="h2">
              Previous prescriptions
              {rx.data && <span className="count-inline mono"> · {rx.data.length} finalized</span>}
            </h2>
          </div>
          <div className="section-head-actions">
            <div className="toolbar-search">
              <label className="sr-only" htmlFor="dash-rx-search">
                Search previous prescriptions
              </label>
              <input
                id="dash-rx-search"
                className="input"
                placeholder="Search medication or practitioner"
                value={rxQuery}
                onChange={(e) => setRxQuery(e.target.value)}
              />
            </div>
            <ButtonLink to="/prescriptions" variant="ghost" size="sm">
              View all
            </ButtonLink>
          </div>
        </div>

        {rx.loading ? (
          <Skeleton lines={3} height={92} />
        ) : rx.error ? (
          <ErrorState error={rx.error} onRetry={rx.reload} />
        ) : (rx.data ?? []).length === 0 ? (
          <EmptyState title="No prescriptions yet">
            When a practitioner finalizes a prescription after your consultation, it appears here.
          </EmptyState>
        ) : filteredPrescriptions.length === 0 ? (
          <EmptyState
            title="No prescriptions match your search"
            action={
              <Button variant="secondary" onClick={() => setRxQuery('')}>
                Reset search
              </Button>
            }
          >
            Try searching by medicine name, dosage, or prescribing doctor.
          </EmptyState>
        ) : (
          <div className="card rx-list-card">
            {filteredPrescriptions.map((p) => {
              const primaryMed = p.items?.[0];
              const extraCount = Math.max(0, (p.items?.length ?? 0) - 1);
              return (
                <article key={p.id} className="rx-list-row">
                  <div className="stack" style={{ gap: 5, minWidth: 0 }}>
                    <div className="row" style={{ gap: 10 }}>
                      <h3 className="h3">
                        {primaryMed ? primaryMed.medicineName : 'Clinical Prescription'}
                        {extraCount > 0 && <span className="hint rx-extra-count">+{extraCount} more</span>}
                      </h3>
                      <StatusBadge status={p.status} />
                    </div>
                    <p className="meta-inline">
                      <span>{p.practitionerName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="mono">
                        {primaryMed ? `${primaryMed.dosage} · ${primaryMed.frequency} · ${primaryMed.duration}` : `${p.items?.length ?? 0} medications`}
                      </span>
                    </p>
                    {p.notes && <p className="muted" style={{ fontSize: 14 }}>{p.notes}</p>}
                  </div>
                  <div className="rx-list-meta">
                    <span className="hint mono nowrap">
                      Issued {fmtDate(p.finalizedAt || p.updatedAt)}
                    </span>
                    <ButtonLink size="sm" variant="secondary" to={`/prescriptions/${p.id}`}>
                      View prescription
                    </ButtonLink>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="section grid grid-2" style={{ alignItems: 'start' }} aria-label="Health monitoring and diagnostics">
        <PatientHealthMetrics />

        <div className="card stack" style={{ gap: 16 }}>
          <div className="row spread" style={{ alignItems: 'baseline' }}>
            <div className="stack" style={{ gap: 2 }}>
              <p className="eyebrow">Diagnostics</p>
              <h2 className="h2">Lab reports &amp; milestones</h2>
            </div>
            <span className="hint mono">{LAB_REPORTS_LOG.length} reports</span>
          </div>
          <div className="clinical-list">
            {LAB_REPORTS_LOG.map((lab) => (
              <div key={lab.id} className="clinical-row">
                <div className="stack" style={{ gap: 2 }}>
                  <span className="clinical-name">{lab.title}</span>
                  <span className="muted" style={{ fontSize: 13.5 }}>{lab.summary}</span>
                  <span className="hint">
                    {lab.lab} · <span className="mono">{lab.date}</span>
                  </span>
                </div>
                <div className="clinical-right">
                  <span className={`clinical-status${lab.status === 'Follow-up scheduled' ? ' is-warn' : ''}`}>
                    {lab.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section india-hub" aria-labelledby="india-hub-title">
        <figure className="india-hub-media">
          <img
            src={CLINIC_IMAGES.hero}
            alt="HealthConnect India clinical consultation studio in Bengaluru"
            referrerPolicy="no-referrer"
          />
        </figure>
        <div className="stack" style={{ gap: 14 }}>
          <p className="eyebrow">HealthConnect India</p>
          <h2 id="india-hub-title" className="h2">
            Bengaluru Care Operations &amp; Support Desk
          </h2>
          <p className="muted">
            Our clinical coordination team supports virtual consultations, prescription fulfillment, and remote follow-ups across India.
          </p>
          <dl className="dl">
            <dt>Address</dt>
            <dd>
              {INDIA_CONTACT.addressLine1}, {INDIA_CONTACT.addressLine2}
            </dd>
            <dt>Direct phone</dt>
            <dd className="mono">{INDIA_CONTACT.phone}</dd>
            <dt>Toll-free</dt>
            <dd className="mono">{INDIA_CONTACT.tollFree}</dd>
            <dt>Email</dt>
            <dd>{INDIA_CONTACT.email}</dd>
            <dt>Hours &amp; urgent</dt>
            <dd>
              {INDIA_CONTACT.hours} · Emergency: <span className="mono">112 / 108</span>
            </dd>
          </dl>
        </div>
      </section>
    </>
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
  const langs = languages(p);
  return (
    <article className="pcard">
      <div className="pcard-head">
        <Avatar id={p.id} name={p.name} size="md" />
        <div className="stack" style={{ gap: 3 }}>
          <p className="label">{p.specialty || 'Specialty'}</p>
          {p.verified && (
            <span className="verified">
              <span aria-hidden="true">✓</span> Verified credentials
            </span>
          )}
        </div>
      </div>
      <h2 className="h2">{p.name}</h2>
      {p.bio && <p className="muted">{p.bio.length > 150 ? `${p.bio.slice(0, 150)}…` : p.bio}</p>}
      <p className="meta-inline">
        {p.yearsExperience != null && p.yearsExperience !== '' && (
          <span className="mono">{p.yearsExperience} yrs experience</span>
        )}
        {p.yearsExperience != null && p.yearsExperience !== '' && langs.length > 0 && <span aria-hidden="true">·</span>}
        {langs.length > 0 && <span>{langs.join(', ')}</span>}
      </p>
      <hr className="divider" />
      <div className="pcard-foot">
        <div className="pcard-opening">
          <p className="label">Next opening</p>
          <p className="mono nowrap">{p.nextAvailable ? fmtDateTime(p.nextAvailable) : 'No open times'}</p>
        </div>
        {!preview && (
          <div className="pcard-actions">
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
            <Avatar id={p.id} name={p.name} size="lg" />
            <div className="stack" style={{ gap: 8 }}>
              {p.verified && (
                <span className="verified">
                  <span aria-hidden="true">✓</span> Verified credentials
                </span>
              )}
              <h1 className="h1">{p.name}</h1>
              <p className="lead">{p.specialty}</p>
              <p className="meta-inline">
                {p.yearsExperience != null && <span className="mono">{p.yearsExperience} yrs experience</span>}
                {p.yearsExperience != null && languages(p).length > 0 && <span aria-hidden="true">·</span>}
                {languages(p).length > 0 && <span>{languages(p).join(', ')}</span>}
              </p>
            </div>
          </div>
          <div className="stack" style={{ gap: 6, justifySelf: 'end', textAlign: 'right' }}>
            <p className="label">Next available consultation</p>
            <p className="h3 mono">{p.nextAvailable ? fmtDateTime(p.nextAvailable) : 'No open times'}</p>
            <p className="hint">{INDIA_CONTACT.regionLabel}</p>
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
        <div className="stack" style={{ gap: 18 }}>
          {(() => {
            const demoProfile = getDemoPatientProfile(me.data.id || me.data.email);
            return (
              <aside className="card stack" style={{ gap: 14 }} aria-label="Clinical and emergency details">
                <div className="row spread">
                  <h2 className="h3">Clinical &amp; care details</h2>
                  <span className="hint mono">{demoProfile.memberId}</span>
                </div>
                <dl className="dl">
                  <dt>Blood group</dt>
                  <dd className="mono">
                    {demoProfile.bloodGroup} · {demoProfile.age} yrs ({demoProfile.sex})
                  </dd>
                  <dt>City</dt>
                  <dd>{demoProfile.city}, India</dd>
                  <dt>Care plan</dt>
                  <dd>{demoProfile.carePlan}</dd>
                  <dt>Primary doctor</dt>
                  <dd>{demoProfile.primaryDoctor}</dd>
                  <dt>Allergies</dt>
                  <dd>{demoProfile.allergies}</dd>
                  <dt>Conditions</dt>
                  <dd>{demoProfile.chronicConditions}</dd>
                  <dt>Emergency</dt>
                  <dd>{demoProfile.emergencyContact}</dd>
                  <dt>Pharmacy</dt>
                  <dd>{demoProfile.preferredPharmacy}</dd>
                </dl>
              </aside>
            );
          })()}

          <aside className="card card-mint stack">
            <h2 className="h3">Your privacy</h2>
            <p className="muted">
              Your details are only shared with practitioners you have an appointment with, and only when needed for your care. Every access
              to your record is logged.
            </p>
          </aside>
        </div>
      </div>
    </>
  );
}
