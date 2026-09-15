import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import {
  Alert,
  Button,
  ButtonLink,
  EmptyState,
  ErrorState,
  Field,
  JOIN_WINDOW_MINUTES,
  Modal,
  Skeleton,
  SlotPicker,
  StatusBadge,
  TIME_ZONE,
  canJoin,
  fmtDate,
  fmtDateTime,
  fmtLongDate,
  fmtTime,
  isActive,
  isToday,
  useLoad,
  useToast,
} from '../components.jsx';

const who = (a, role) => (role === 'PATIENT' ? a.practitionerName : role === 'PRACTITIONER' ? a.patientName : `${a.patientName} with ${a.practitionerName}`);

export function AppointmentCard({ appt: a, role, onCancel, onReschedule }) {
  const d = new Date(a.startTime);
  const muted = ['CANCELLED', 'FAILED'].includes(a.status);
  const future = new Date(a.startTime) > Date.now();
  return (
    <article className={`appt${muted ? ' appt-muted' : ''}`}>
      <div className="date-block" aria-hidden="true">
        <small>{d.toLocaleDateString(undefined, { month: 'short' })}</small>
        <b>{d.getDate()}</b>
      </div>
      <div className="stack" style={{ gap: 6, minWidth: 0 }}>
        <div className="row" style={{ gap: 10 }}>
          <h3 className="appt-title">{who(a, role)}</h3>
          <StatusBadge status={a.status} rescheduled={a.rescheduled} />
        </div>
        <p className="muted">
          {fmtDate(a.startTime)} · {fmtTime(a.startTime)}–{fmtTime(a.endTime)}
          {a.specialty && role === 'PATIENT' ? ` · ${a.specialty}` : ''}
        </p>
      </div>
      <div className="appt-actions">
        {role !== 'ADMIN' && canJoin(a) && (
          <ButtonLink size="sm" to={`/consult/${a.id}`}>
            {a.status === 'IN_PROGRESS' ? 'Rejoin' : role === 'PRACTITIONER' ? 'Start consultation' : 'Join consultation'}
          </ButtonLink>
        )}
        {onReschedule && a.status === 'CONFIRMED' && future && (
          <Button size="sm" variant="secondary" onClick={() => onReschedule(a)}>
            Reschedule
          </Button>
        )}
        {onCancel && a.status === 'CONFIRMED' && (
          <Button size="sm" variant="ghost" onClick={() => onCancel(a)}>
            Cancel
          </Button>
        )}
        <ButtonLink size="sm" variant="ghost" to={`/appointments/${a.id}`} aria-label={`Details for appointment with ${who(a, role)}`}>
          Details
        </ButtonLink>
      </div>
    </article>
  );
}

const FILTERS = {
  today: ['Today', (a) => isToday(a.startTime) && !['CANCELLED', 'FAILED'].includes(a.status)],
  upcoming: ['Upcoming', isActive],
  completed: ['Completed', (a) => a.status === 'COMPLETED'],
  cancelled: ['Cancelled', (a) => ['CANCELLED', 'FAILED'].includes(a.status)],
  all: ['All', () => true],
};

export function Appointments({ initialTab = 'upcoming' }) {
  const { user } = useAuth();
  const list = useLoad(() => api('/api/appointments/me'));
  const [tab, setTab] = useState(initialTab);
  const [cancelling, setCancelling] = useState(null);
  const [rescheduling, setRescheduling] = useState(null);

  const isPractitioner = user.role === 'PRACTITIONER';
  const tabs = isPractitioner ? ['today', 'upcoming', 'completed', 'cancelled', 'all'] : ['upcoming', 'completed', 'cancelled', 'all'];
  const data = list.data ?? [];
  const rows = data
    .filter(FILTERS[tab][1])
    .sort((a, b) => (tab === 'upcoming' || tab === 'today' ? 1 : -1) * (new Date(a.startTime) - new Date(b.startTime)));
  const replace = (updated) => list.setData((d) => d.map((x) => (x.id === updated.id ? updated : x)));
  const title = initialTab === 'today' ? 'Consultations' : isPractitioner ? 'Schedule' : 'My appointments';

  return (
    <>
      <header className="section-head" style={{ marginTop: 24 }}>
        <div className="stack" style={{ gap: 8 }}>
          <p className="eyebrow">{isPractitioner ? 'Practice' : 'Appointments'}</p>
          <h1 className="h1">{title}</h1>
        </div>
        {user.role === 'PATIENT' && <ButtonLink to="/find">Book a consultation</ButtonLink>}
      </header>

      <div className="tabs" role="group" aria-label="Filter appointments">
        {tabs.map((t) => (
          <button key={t} type="button" className="tab" aria-pressed={t === tab} onClick={() => setTab(t)}>
            {FILTERS[t][0]}
            {list.data && <span className="count">{data.filter(FILTERS[t][1]).length}</span>}
          </button>
        ))}
      </div>

      {list.loading ? (
        <Skeleton lines={3} />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={list.reload} />
      ) : rows.length === 0 ? (
        <EmptyState
          title={tab === 'cancelled' ? 'No cancelled appointments' : tab === 'completed' ? 'No completed consultations yet' : 'No appointments here'}
          action={user.role === 'PATIENT' && tab !== 'cancelled' && <ButtonLink to="/find">Find a practitioner</ButtonLink>}
        >
          {user.role === 'PATIENT' ? 'Book a consultation with a verified practitioner to get started.' : 'Appointments booked by patients will appear here.'}
        </EmptyState>
      ) : (
        <div className="stack">
          {rows.map((a) => (
            <AppointmentCard key={a.id} appt={a} role={user.role} onCancel={setCancelling} onReschedule={setRescheduling} />
          ))}
        </div>
      )}

      <CancelDialog appt={cancelling} onClose={() => setCancelling(null)} onDone={replace} />
      <RescheduleDialog appt={rescheduling} onClose={() => setRescheduling(null)} onDone={replace} />
    </>
  );
}

export function CancelDialog({ appt, onClose, onDone }) {
  const { user } = useAuth();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    setReason('');
    setError(null);
  }, [appt?.id]);

  const submit = async () => {
    setLoading(true);
    setError(null);
    try {
      const updated = await api(`/api/appointments/${appt.id}/cancel`, { method: 'PUT', body: { reason: reason.trim() || null } });
      onDone(updated);
      toast('Appointment cancelled. The time has been released.');
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={!!appt}
      title="Cancel this appointment?"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            Keep appointment
          </Button>
          <Button variant="danger" loading={loading} onClick={submit}>
            Cancel appointment
          </Button>
        </>
      }
    >
      {appt && (
        <>
          <p className="muted">
            {who(appt, user.role)} · {fmtDateTime(appt.startTime)}. This can't be undone.
          </p>
          {error && <Alert type="error">{error}</Alert>}
          <Field label="Reason (optional)" hint="Please don't include medical details.">
            {(p) => <textarea {...p} className="textarea" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />}
          </Field>
        </>
      )}
    </Modal>
  );
}

export function RescheduleDialog({ appt, onClose, onDone }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (!appt) return;
    setData(null);
    try {
      const [slots, booked] = await Promise.all([
        api(`/api/practitioners/${appt.practitionerId}/availability`),
        api(`/api/appointments/booked?practitionerId=${encodeURIComponent(appt.practitionerId)}`),
      ]);
      setData({ slots, booked });
    } catch (e) {
      setError(e.message);
    }
  }, [appt]);

  useEffect(() => {
    setSelected(null);
    setError(null);
    load();
  }, [load]);

  const submit = async () => {
    setLoading(true);
    setError(null);
    try {
      const updated = await api(`/api/appointments/${appt.id}/reschedule`, { method: 'PUT', body: { slotId: selected.id } });
      onDone(updated);
      toast(`Rescheduled to ${fmtDateTime(updated.startTime)}.`);
      onClose();
    } catch (e) {
      setError(e.message);
      if (e.status === 409) {
        setSelected(null);
        load();
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={!!appt}
      title="Choose a new time"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            Keep current time
          </Button>
          <Button onClick={submit} disabled={!selected} loading={loading}>
            Confirm new time
          </Button>
        </>
      }
    >
      {appt && (
        <>
          <p className="muted">
            Currently {fmtLongDate(appt.startTime)} at {fmtTime(appt.startTime)}. Your current time is released only after the new one is
            confirmed.
          </p>
          {error && <Alert type="error">{error}</Alert>}
          {!data ? <Skeleton lines={2} height={52} /> : <SlotPicker slots={data.slots} bookedIds={data.booked} selectedId={selected?.id} onSelect={setSelected} />}
        </>
      )}
    </Modal>
  );
}

export function AppointmentDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  const appt = useLoad(() => api(`/api/appointments/${id}`), [id]);
  const rx = useLoad(() => api(`/api/appointments/${id}/prescription`).catch((e) => (e.status === 404 ? null : Promise.reject(e))), [id]);
  const [cancelling, setCancelling] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const [patient, setPatient] = useState({ data: null, loading: false, error: null });

  if (appt.loading) return <Skeleton lines={3} height={140} />;
  if (appt.error) {
    if (appt.error.status === 403)
      return (
        <EmptyState title="Access restricted" action={<ButtonLink to="/">Back to dashboard</ButtonLink>}>
          This appointment belongs to another account.
        </EmptyState>
      );
    if (appt.error.status === 404)
      return (
        <EmptyState title="Appointment not found" action={<ButtonLink to="/">Back to dashboard</ButtonLink>}>
          It may have been removed.
        </EmptyState>
      );
    return <ErrorState error={appt.error} onRetry={appt.reload} />;
  }

  const a = appt.data;
  const isPractitioner = user.role === 'PRACTITIONER';
  const participant = user.role !== 'ADMIN';
  const future = new Date(a.startTime) > Date.now();

  const showPatient = async () => {
    setPatient({ data: null, loading: true, error: null });
    try {
      setPatient({ data: await api(`/api/patients/${a.patientId}`), loading: false, error: null });
    } catch (e) {
      setPatient({ data: null, loading: false, error: e });
    }
  };

  return (
    <>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link to={user.role === 'ADMIN' ? '/admin/appointments' : '/appointments'}>Appointments</Link> / Details
      </nav>
      {location.state?.justBooked && (
        <div style={{ marginBottom: 16 }}>
          <Alert type="success">
            <span>
              <strong>Appointment confirmed.</strong> {fmtLongDate(a.startTime)} at {fmtTime(a.startTime)} with {a.practitionerName}.
            </span>
          </Alert>
        </div>
      )}

      <section className="hero hero-soft">
        <div className="row spread" style={{ alignItems: 'end', gap: 24 }}>
          <div className="stack" style={{ gap: 14 }}>
            <div>
              <StatusBadge status={a.status} rescheduled={a.rescheduled} />
            </div>
            <h1 className="h1">{who(a, user.role)}</h1>
            <p className="lead">
              {fmtLongDate(a.startTime)} · {fmtTime(a.startTime)}–{fmtTime(a.endTime)} <span className="hint">({TIME_ZONE})</span>
            </p>
            {a.rescheduled && a.status === 'CONFIRMED' && <p className="label">This appointment was moved to a new time.</p>}
          </div>
          <div className="row">
            {participant && canJoin(a) && (
              <ButtonLink size="lg" to={`/consult/${a.id}`}>
                {a.status === 'IN_PROGRESS' ? 'Rejoin consultation' : isPractitioner ? 'Start consultation' : 'Join consultation'}
              </ButtonLink>
            )}
            {participant && a.status === 'CONFIRMED' && future && (
              <Button variant="secondary" onClick={() => setRescheduling(true)}>
                Reschedule
              </Button>
            )}
            {a.status === 'CONFIRMED' && (
              <Button variant="ghost" onClick={() => setCancelling(true)}>
                Cancel
              </Button>
            )}
          </div>
        </div>
      </section>

      <div className="grid grid-2" style={{ marginTop: 24, alignItems: 'start' }}>
        <section className="card stack" style={{ gap: 16 }}>
          <h2 className="h3">Appointment</h2>
          <dl className="dl">
            <dt>Practitioner</dt>
            <dd>{a.practitionerName}</dd>
            <dt>Specialty</dt>
            <dd>{a.specialty || '—'}</dd>
            <dt>Patient</dt>
            <dd>{a.patientName}</dd>
            <dt>Type</dt>
            <dd>Video consultation</dd>
            <dt>Booked</dt>
            <dd>{fmtDateTime(a.createdAt)}</dd>
            {a.startedAt && (
              <>
                <dt>Started</dt>
                <dd>{fmtDateTime(a.startedAt)}</dd>
              </>
            )}
            {a.completedAt && (
              <>
                <dt>Completed</dt>
                <dd>{fmtDateTime(a.completedAt)}</dd>
              </>
            )}
            {a.cancelledAt && (
              <>
                <dt>Cancelled</dt>
                <dd>
                  {fmtDateTime(a.cancelledAt)}
                  {a.cancelReason && <span className="muted"> — {a.cancelReason}</span>}
                </dd>
              </>
            )}
          </dl>
          {participant && a.status === 'CONFIRMED' && !canJoin(a) && (
            <Alert type="info">The consultation room opens {JOIN_WINDOW_MINUTES} minutes before the appointment.</Alert>
          )}
        </section>

        <section className="card stack" style={{ gap: 12 }}>
          <h2 className="h3">Visit notes</h2>
          <p className="label">Reason for visit</p>
          <p className={a.reason ? '' : 'muted'}>{a.reason || 'No reason was shared.'}</p>
          {a.status === 'COMPLETED' && (
            <>
              <p className="label">Consultation summary</p>
              <p className={a.summary ? '' : 'muted'} style={{ whiteSpace: 'pre-wrap' }}>
                {a.summary || 'No summary was recorded.'}
              </p>
            </>
          )}
        </section>

        <section className="card stack" style={{ gap: 12 }}>
          <h2 className="h3">Prescription</h2>
          {rx.loading ? (
            <Skeleton lines={1} height={48} />
          ) : rx.error ? (
            <ErrorState error={rx.error} onRetry={rx.reload} />
          ) : rx.data ? (
            <div className="row spread">
              <div className="stack" style={{ gap: 6 }}>
                <StatusBadge status={rx.data.status} />
                <span className="hint">
                  {rx.data.items.length} item{rx.data.items.length === 1 ? '' : 's'}
                  {rx.data.finalizedAt && ` · issued ${fmtDate(rx.data.finalizedAt)}`}
                </span>
              </div>
              {isPractitioner && rx.data.status === 'DRAFT' ? (
                <ButtonLink to={`/prescriptions/${rx.data.id}/edit`}>Continue editing</ButtonLink>
              ) : (
                <ButtonLink variant="secondary" to={`/prescriptions/${rx.data.id}`}>
                  View prescription
                </ButtonLink>
              )}
            </div>
          ) : isPractitioner && ['IN_PROGRESS', 'COMPLETED'].includes(a.status) ? (
            <div className="row spread">
              <p className="muted">No prescription yet.</p>
              <ButtonLink to={`/prescriptions/new/${a.id}`}>Create prescription</ButtonLink>
            </div>
          ) : (
            <p className="muted">
              {isPractitioner ? 'You can create a prescription once the consultation starts.' : 'No prescription has been issued for this consultation.'}
            </p>
          )}
        </section>

        {isPractitioner && (
          <section className="card stack" style={{ gap: 12 }}>
            <h2 className="h3">Patient details</h2>
            {patient.data ? (
              <dl className="dl">
                <dt>Name</dt>
                <dd>{patient.data.name}</dd>
                <dt>Date of birth</dt>
                <dd>{patient.data.dateOfBirth ? new Date(`${patient.data.dateOfBirth}T00:00`).toLocaleDateString() : '—'}</dd>
                <dt>Phone</dt>
                <dd>{patient.data.phone || '—'}</dd>
              </dl>
            ) : (
              <>
                <p className="muted">Shown only when needed for care. Access is recorded in the audit log.</p>
                {patient.error && <Alert type="error">{patient.error.message}</Alert>}
                <div>
                  <Button variant="secondary" loading={patient.loading} onClick={showPatient}>
                    Show patient details
                  </Button>
                </div>
              </>
            )}
          </section>
        )}
      </div>

      <CancelDialog appt={cancelling ? a : null} onClose={() => setCancelling(false)} onDone={appt.setData} />
      <RescheduleDialog appt={rescheduling ? a : null} onClose={() => setRescheduling(false)} onDone={appt.setData} />
    </>
  );
}
