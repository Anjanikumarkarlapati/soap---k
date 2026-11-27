import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import {
  Avatar,
  Button,
  ButtonLink,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  JOIN_WINDOW_MINUTES,
  Logo,
  Skeleton,
  StatusBadge,
  TIME_ZONE,
  canJoin,
  fmtLongDate,
  fmtTime,
  useLoad,
  useToast,
} from '../components.jsx';

/** Focused room: no site navigation, only what this consultation needs. */
export default function ConsultationRoom() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const appt = useLoad(() => api(`/api/appointments/${id}`), [id]);

  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState(null);
  const [stream, setStream] = useState(null);
  const [mediaError, setMediaError] = useState(null);
  const [micOn, setMicOn] = useState(true);
  const [summary, setSummary] = useState('');
  const [confirmComplete, setConfirmComplete] = useState(false);
  const [completing, setCompleting] = useState(false);
  const videoRef = useRef(null);
  const isPractitioner = user.role === 'PRACTITIONER';

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream;
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, [stream]);

  useEffect(() => {
    if (appt.data?.summary) setSummary(appt.data.summary);
  }, [appt.data?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep both participants in sync when the other side starts or completes the session.
  useEffect(() => {
    const timer = setInterval(() => api(`/api/appointments/${id}`).then(appt.setData, () => {}), 15000);
    return () => clearInterval(timer);
  }, [id, appt.setData]);

  const toggleCamera = async () => {
    if (stream) {
      setStream(null);
      return;
    }
    setMediaError(null);
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      media.getAudioTracks().forEach((t) => (t.enabled = micOn));
      setStream(media);
    } catch {
      setMediaError('Camera or microphone access was blocked. Allow access in your browser settings and try again.');
    }
  };

  const toggleMic = () => {
    setMicOn(!micOn);
    stream?.getAudioTracks().forEach((t) => (t.enabled = !micOn));
  };

  const join = async () => {
    setJoining(true);
    setJoinError(null);
    try {
      await api(`/api/appointments/${id}/room`);
      appt.setData(await api(`/api/appointments/${id}/start`, { method: 'POST' }));
    } catch (e) {
      setJoinError(e.message);
    } finally {
      setJoining(false);
    }
  };

  const complete = async () => {
    setCompleting(true);
    try {
      appt.setData(await api(`/api/appointments/${id}/complete`, { method: 'POST', body: { summary: summary.trim() || null } }));
      setConfirmComplete(false);
      setStream(null);
      toast('Consultation completed.');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setCompleting(false);
    }
  };

  const leave = () => {
    setStream(null);
    navigate(`/appointments/${id}`);
  };

  if (appt.loading)
    return (
      <div className="page">
        <Skeleton lines={2} height={220} />
      </div>
    );
  if (appt.error)
    return (
      <div className="page">
        {appt.error.status === 403 || appt.error.status === 404 ? (
          <EmptyState title="You can't join this consultation" action={<ButtonLink to="/">Back to dashboard</ButtonLink>}>
            This room is only available to the patient and practitioner on the appointment.
          </EmptyState>
        ) : (
          <ErrorState error={appt.error} onRetry={appt.reload} />
        )}
      </div>
    );

  const a = appt.data;
  const other = isPractitioner ? a.patientName : a.practitionerName;
  const live = a.status === 'IN_PROGRESS';
  const ended = ['COMPLETED', 'CANCELLED', 'FAILED'].includes(a.status);
  const eligible = canJoin(a);
  const opensAt = new Date(new Date(a.startTime).getTime() - JOIN_WINDOW_MINUTES * 60000);

  return (
    <div className="room">
      <header className="room-bar">
        <Button variant="ghost" size="sm" onClick={leave}>
          ← Leave room
        </Button>
        <Logo size={24} />
        <div className="stack" style={{ gap: 2, flex: 1, minWidth: 220 }}>
          <h1 className="h3">Consultation with {other}</h1>
          <p className="hint">
            {fmtLongDate(a.startTime)} · {fmtTime(a.startTime)}–{fmtTime(a.endTime)} ({TIME_ZONE})
          </p>
        </div>
        {live ? <span className="live">Live · secure session</span> : <span className="hint">Private, encrypted room</span>}
        <StatusBadge status={a.status} rescheduled={a.rescheduled} />
      </header>

      <main className="room-main" id="main">
        <section className="stage" aria-label="Consultation video">
          {ended ? (
            <div className="stage-center">
              <h2 className="h1">{a.status === 'COMPLETED' ? 'Consultation completed' : 'This consultation is no longer active'}</h2>
              <p style={{ color: 'var(--green-200)', maxWidth: 440 }}>
                {a.status === 'COMPLETED'
                  ? isPractitioner
                    ? 'You can now create and finalize a prescription.'
                    : 'If your practitioner issues a prescription, it will appear under Prescriptions once finalized.'
                  : 'Return to your appointments to book a new time.'}
              </p>
              <div className="row" style={{ justifyContent: 'center' }}>
                {isPractitioner && a.status === 'COMPLETED' && (
                  <ButtonLink variant="light" to={`/prescriptions/new/${a.id}`}>
                    Create prescription
                  </ButtonLink>
                )}
                <ButtonLink variant="light" to={`/appointments/${a.id}`}>
                  View appointment
                </ButtonLink>
              </div>
            </div>
          ) : (
            <>
              <div className="stage-center" aria-live="polite">
                <Avatar name={other} size="lg" />
                <h2 className="h2">{live ? other : 'Ready when you are'}</h2>
                <p style={{ color: 'var(--green-200)', maxWidth: 440 }}>
                  {live
                    ? `Session ${a.roomId.slice(0, 8)} is open. The video feed is delivered by your organisation's consultation provider.`
                    : eligible
                      ? `Join to let ${other} know you're here.`
                      : `The room opens ${JOIN_WINDOW_MINUTES} minutes before the appointment, at ${fmtTime(opensAt)}.`}
                </p>
                {!live && (
                  <Button variant="light" size="lg" loading={joining} disabled={!eligible} onClick={join}>
                    {isPractitioner ? 'Start consultation' : 'Join consultation'}
                  </Button>
                )}
                {joinError && (
                  <p className="alert alert-error" role="alert">
                    {joinError}
                  </p>
                )}
              </div>
              <div className="self-view">
                {stream ? <video ref={videoRef} autoPlay playsInline muted aria-label="Your camera preview" /> : <span>Your camera is off</span>}
              </div>
              <div className="stage-controls">
                <button type="button" className="control" aria-pressed={!!stream} onClick={toggleCamera}>
                  {stream ? 'Camera on' : 'Camera off'}
                </button>
                <button type="button" className="control" aria-pressed={micOn} onClick={toggleMic} disabled={!stream}>
                  {micOn ? 'Mic on' : 'Mic muted'}
                </button>
                <button type="button" className="control control-end" onClick={leave}>
                  Leave
                </button>
              </div>
            </>
          )}
          {mediaError && (
            <div className="alert alert-error" role="alert" style={{ position: 'absolute', top: 16, left: 16, right: 16 }}>
              {mediaError}
            </div>
          )}
        </section>

        <aside className="stack" style={{ gap: 16, alignContent: 'start' }}>
          <section className="card stack" style={{ gap: 14 }}>
            <h2 className="h3">Appointment</h2>
            <dl className="dl">
              <dt>{isPractitioner ? 'Patient' : 'Practitioner'}</dt>
              <dd>{other}</dd>
              {!isPractitioner && (
                <>
                  <dt>Specialty</dt>
                  <dd>{a.specialty}</dd>
                </>
              )}
              <dt>Time</dt>
              <dd>
                {fmtTime(a.startTime)}–{fmtTime(a.endTime)}
              </dd>
            </dl>
            {a.reason && (
              <>
                <p className="label">Reason for visit</p>
                <p>{a.reason}</p>
              </>
            )}
          </section>

          {isPractitioner ? (
            <section className="card stack" style={{ gap: 14 }}>
              <h2 className="h3">Consultation notes</h2>
              <Field label="Summary" hint="Saved when you complete the consultation. Visible to the patient.">
                {(p) => (
                  <textarea
                    {...p}
                    className="textarea"
                    rows={6}
                    maxLength={4000}
                    value={summary}
                    disabled={!live}
                    onChange={(e) => setSummary(e.target.value)}
                  />
                )}
              </Field>
              <Button onClick={() => setConfirmComplete(true)} disabled={!live}>
                Complete consultation
              </Button>
              {live || a.status === 'COMPLETED' ? (
                <ButtonLink variant="secondary" to={`/prescriptions/new/${a.id}`}>
                  Create prescription
                </ButtonLink>
              ) : (
                <p className="hint">Start the consultation to add notes or a prescription.</p>
              )}
            </section>
          ) : (
            <section className="card card-mint stack" style={{ gap: 10 }}>
              <h2 className="h3">During your visit</h2>
              <ul className="muted" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
                <li>Find a quiet, private space.</li>
                <li>Your practitioner only sees what's needed for this consultation.</li>
                <li>Prescriptions appear under Prescriptions once finalized.</li>
              </ul>
            </section>
          )}
        </aside>
      </main>

      <ConfirmDialog
        open={confirmComplete}
        title="Complete this consultation?"
        confirmLabel="Complete consultation"
        loading={completing}
        onConfirm={complete}
        onCancel={() => setConfirmComplete(false)}
      >
        The session closes for both participants and your notes are saved to the appointment. You can still create a prescription afterwards.
      </ConfirmDialog>
    </div>
  );
}
