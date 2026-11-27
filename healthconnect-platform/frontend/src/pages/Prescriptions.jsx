import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import {
  Alert,
  BrandWordmark,
  Button,
  ButtonLink,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Skeleton,
  StatusBadge,
  fmtDate,
  fmtLongDate,
  fmtTime,
  useLoad,
  useToast,
} from '../components.jsx';
import PrescriptionAnalyzerChat from '../components/PrescriptionAnalyzerChat.jsx';

export function PrescriptionCard({ p, role }) {
  return (
    <article className="card stack" style={{ gap: 12 }}>
      <div className="row spread">
        <StatusBadge status={p.status} />
        <span className="hint">{p.status === 'FINALIZED' ? `Issued ${fmtDate(p.finalizedAt)}` : `Updated ${fmtDate(p.updatedAt)}`}</span>
      </div>
      <h3 className="h3">{role === 'PATIENT' ? p.practitionerName : p.patientName}</h3>
      <p className="muted">
        {p.items.length} item{p.items.length === 1 ? '' : 's'}
      </p>
      <div>
        {role === 'PRACTITIONER' && p.status === 'DRAFT' ? (
          <ButtonLink size="sm" to={`/prescriptions/${p.id}/edit`}>
            Continue editing
          </ButtonLink>
        ) : (
          <ButtonLink size="sm" variant="secondary" to={`/prescriptions/${p.id}`}>
            View prescription
          </ButtonLink>
        )}
      </div>
    </article>
  );
}

export function Prescriptions() {
  const { user } = useAuth();
  const isPractitioner = user.role === 'PRACTITIONER';
  const list = useLoad(() => api('/api/prescriptions/me'));
  const [tab, setTab] = useState(isPractitioner ? 'DRAFT' : 'FINALIZED');
  const data = list.data ?? [];
  const rows = isPractitioner ? data.filter((p) => p.status === tab) : data;

  return (
    <>
      <header className="section-head" style={{ marginTop: 24 }}>
        <div className="stack" style={{ gap: 8 }}>
          <p className="eyebrow">Digital prescriptions</p>
          <h1 className="h1">Prescriptions</h1>
        </div>
      </header>
      <PrescriptionAnalyzerChat prescriptions={data} variant="full" />

      <div className="section-head" style={{ marginTop: 36 }}>
        <div className="stack" style={{ gap: 4 }}>
          <p className="eyebrow">Prescription archive</p>
          <h2 className="h2">
            {isPractitioner ? (tab === 'DRAFT' ? 'Draft prescriptions' : 'Finalized prescriptions') : 'Previous prescriptions'}
          </h2>
        </div>
      </div>
      {isPractitioner && (
        <div className="tabs" role="group" aria-label="Filter prescriptions">
          {[
            ['DRAFT', 'Drafts'],
            ['FINALIZED', 'Finalized'],
          ].map(([key, label]) => (
            <button key={key} type="button" className="tab" aria-pressed={tab === key} onClick={() => setTab(key)}>
              {label}
              {list.data && <span className="count">{data.filter((p) => p.status === key).length}</span>}
            </button>
          ))}
        </div>
      )}
      {list.loading ? (
        <Skeleton lines={3} />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={list.reload} />
      ) : rows.length === 0 ? (
        <EmptyState title={isPractitioner ? (tab === 'DRAFT' ? 'No drafts awaiting finalization' : 'No finalized prescriptions') : 'No prescriptions yet'}>
          {isPractitioner
            ? 'Create a prescription from an active or completed consultation.'
            : 'When a practitioner finalizes a prescription after your consultation, it will appear here. Drafts are not shown until they are finalized.'}
        </EmptyState>
      ) : (
        <div className="grid grid-3">
          {rows.map((p) => (
            <PrescriptionCard key={p.id} p={p} role={user.role} />
          ))}
        </div>
      )}
    </>
  );
}

export function RxDocument({ p }) {
  return (
    <article className="rx" aria-labelledby="rx-title">
      <header className="rx-head">
        <div className="stack" style={{ gap: 8 }}>
          <BrandWordmark size={22} />
          <p className="label" style={{ marginTop: 4 }}>Digital prescription</p>
          <h2 id="rx-title" className="h2">
            {p.patientName}
          </h2>
          <p className="muted">Prescribed by {p.practitionerName}</p>
        </div>
        <div className="stack" style={{ gap: 8, justifyItems: 'end' }}>
          <StatusBadge status={p.status} />
          {p.status === 'FINALIZED' ? (
            <p className="hint">
              <span aria-hidden="true">🔒 </span>Locked · issued {fmtLongDate(p.finalizedAt)} at {fmtTime(p.finalizedAt)}
            </p>
          ) : (
            <p className="hint">Draft · not visible to the patient</p>
          )}
        </div>
      </header>
      <div className="rx-body">
        <div>
          {p.items.map((it, i) => (
            <div className="rx-item" key={i}>
              <span className="rx-num" aria-hidden="true">
                {i + 1}
              </span>
              <div className="stack" style={{ gap: 6 }}>
                <h3 className="h3">{it.medicineName}</h3>
                <dl className="dl" style={{ gridTemplateColumns: 'repeat(3, max-content 1fr)', gap: '4px 12px' }}>
                  <dt>Dosage</dt>
                  <dd>{it.dosage}</dd>
                  <dt>Frequency</dt>
                  <dd>{it.frequency}</dd>
                  <dt>Duration</dt>
                  <dd>{it.duration}</dd>
                </dl>
                {it.instructions && <p className="muted">{it.instructions}</p>}
              </div>
            </div>
          ))}
        </div>
        {p.notes && (
          <div className="card card-mint">
            <p className="label">Practitioner instructions</p>
            <p style={{ whiteSpace: 'pre-wrap', marginTop: 6 }}>{p.notes}</p>
          </div>
        )}
        <dl className="dl hint">
          <dt>Prescription ID</dt>
          <dd className="mono">{p.id}</dd>
          <dt>Consultation</dt>
          <dd>
            <Link to={`/appointments/${p.appointmentId}`}>View appointment</Link>
          </dd>
        </dl>
      </div>
    </article>
  );
}

export function PrescriptionView() {
  const { id } = useParams();
  const { user } = useAuth();
  const rx = useLoad(() => api(`/api/prescriptions/${id}`), [id]);

  if (rx.loading) return <Skeleton lines={2} height={200} />;
  if (rx.error)
    return rx.error.status === 404 || rx.error.status === 403 ? (
      <EmptyState title="Prescription not available" action={<ButtonLink to="/prescriptions">Back to prescriptions</ButtonLink>}>
        It may not have been issued yet, or it belongs to another account.
      </EmptyState>
    ) : (
      <ErrorState error={rx.error} onRetry={rx.reload} />
    );

  const p = rx.data;
  return (
    <>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link to="/prescriptions">Prescriptions</Link> / {fmtDate(p.createdAt)}
      </nav>
      <div className="stack" style={{ gap: 24 }}>
        <div className="stack" style={{ gap: 16 }}>
          <RxDocument p={p} />
          <div className="row">
            {user.role === 'PRACTITIONER' && p.status === 'DRAFT' && <ButtonLink to={`/prescriptions/${p.id}/edit`}>Continue editing</ButtonLink>}
            {p.status === 'FINALIZED' && (
              <Button variant="secondary" onClick={() => window.print()}>
                Print
              </Button>
            )}
          </div>
        </div>
        <PrescriptionAnalyzerChat
          patientId={p.patientId}
          prescriptionId={p.id}
          prescriptions={[p]}
          variant="description"
        />
      </div>
    </>
  );
}

const emptyItem = () => ({ medicineName: '', dosage: '', frequency: '', duration: '', instructions: '' });
const REQUIRED = [
  ['medicineName', 'Medicine', 'e.g. Amoxicillin'],
  ['dosage', 'Dosage', '500 mg'],
  ['frequency', 'Frequency', 'Twice daily'],
  ['duration', 'Duration', '5 days'],
];

export function PrescriptionWorkspace() {
  const { id, appointmentId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const draftKey = `hc.rx.${id || appointmentId}`;

  const ctx = useLoad(async () => {
    if (id) {
      const p = await api(`/api/prescriptions/${id}`);
      return { p, a: await api(`/api/appointments/${p.appointmentId}`) };
    }
    const a = await api(`/api/appointments/${appointmentId}`);
    const p = await api(`/api/appointments/${appointmentId}/prescription`).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    return { p, a };
  }, [id, appointmentId]);

  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState(null);
  const [restored, setRestored] = useState(false);
  const [step, setStep] = useState('draft');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [finalizing, setFinalizing] = useState(false);

  useEffect(() => {
    if (!ctx.data) return;
    const { p } = ctx.data;
    if (p?.status === 'FINALIZED') {
      navigate(`/prescriptions/${p.id}`, { replace: true });
      return;
    }
    setSaved(p);
    let local = null;
    try {
      local = JSON.parse(sessionStorage.getItem(draftKey));
    } catch {
      /* ignore */
    }
    setRestored(!!local);
    setForm(local ?? (p ? { notes: p.notes ?? '', items: p.items.map((i) => ({ ...emptyItem(), ...i, instructions: i.instructions ?? '' })) } : { notes: '', items: [emptyItem()] }));
  }, [ctx.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = (next) => {
    setForm(next);
    sessionStorage.setItem(draftKey, JSON.stringify(next)); // unsaved work survives a session expiry or reload
  };
  const setItem = (i, key, value) => update({ ...form, items: form.items.map((it, j) => (j === i ? { ...it, [key]: value } : it)) });

  const saveDraft = async (review) => {
    const next = {};
    form.items.forEach((it, i) => REQUIRED.forEach(([k]) => !it[k].trim() && (next[`${i}.${k}`] = 'Required')));
    setErrors(next);
    if (Object.keys(next).length) {
      setError('Complete the required fields for each medicine.');
      return;
    }
    setSaving(true);
    setError(null);
    const body = {
      notes: form.notes.trim() || null,
      items: form.items.map((it) => ({
        medicineName: it.medicineName.trim(),
        dosage: it.dosage.trim(),
        frequency: it.frequency.trim(),
        duration: it.duration.trim(),
        instructions: it.instructions.trim() || null,
      })),
    };
    try {
      const p = saved
        ? await api(`/api/prescriptions/${saved.id}`, { method: 'PUT', body })
        : await api('/api/prescriptions', { method: 'POST', body: { appointmentId: ctx.data.a.id, ...body } });
      setSaved(p);
      sessionStorage.removeItem(draftKey);
      setRestored(false);
      if (review) setStep('review');
      else toast('Draft saved.');
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const finalize = async () => {
    setFinalizing(true);
    try {
      const p = await api(`/api/prescriptions/${saved.id}/finalize`, { method: 'POST' });
      sessionStorage.removeItem(draftKey);
      toast('Prescription finalized and shared with the patient.');
      navigate(`/prescriptions/${p.id}`, { replace: true });
    } catch (e) {
      // Never imply issuance when persistence failed.
      setError(`The prescription was not finalized. ${e.message}`);
      setConfirm(false);
      setFinalizing(false);
    }
  };

  if (ctx.loading || (!form && !ctx.error)) return <Skeleton lines={3} height={120} />;
  if (ctx.error)
    return ctx.error.status === 403 || ctx.error.status === 404 ? (
      <EmptyState title="Workspace not available" action={<ButtonLink to="/prescriptions">Back to prescriptions</ButtonLink>}>
        You can only prescribe for your own consultations.
      </EmptyState>
    ) : (
      <ErrorState error={ctx.error} onRetry={ctx.reload} />
    );

  const { a } = ctx.data;
  if (!saved && !['IN_PROGRESS', 'COMPLETED'].includes(a.status)) {
    return (
      <EmptyState title="Prescription not available yet" action={<ButtonLink to={`/appointments/${a.id}`}>Back to appointment</ButtonLink>}>
        Prescriptions can be created once the consultation has started.
      </EmptyState>
    );
  }

  return (
    <>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link to="/prescriptions">Prescriptions</Link> / Workspace
      </nav>
      <header className="section-head">
        <div className="stack" style={{ gap: 10 }}>
          <p className="eyebrow">Prescription workspace</p>
          <h1 className="h1">{a.patientName}</h1>
          <div className="row" style={{ gap: 8 }}>
            <span className="muted">Consultation {fmtLongDate(a.startTime)}</span>
            <StatusBadge status={a.status} />
          </div>
        </div>
        <ol className="steps" aria-label="Prescription progress">
          <li className={step === 'review' ? 'done' : ''} aria-current={step === 'draft' ? 'step' : undefined}>
            1 · Draft
          </li>
          <li aria-current={step === 'review' ? 'step' : undefined}>2 · Review</li>
          <li>3 · Finalized</li>
        </ol>
      </header>

      {error && (
        <div style={{ marginBottom: 16 }}>
          <Alert type="error">{error}</Alert>
        </div>
      )}

      {step === 'draft' ? (
        <div className="split">
          <form
            className="stack"
            style={{ gap: 14 }}
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              saveDraft(true);
            }}
          >
            {restored && <Alert type="info">We restored changes you hadn't saved yet.</Alert>}
            {form.items.map((it, i) => (
              <fieldset key={i} className="item-row" style={{ margin: 0 }}>
                <legend className="sr-only">Medicine {i + 1}</legend>
                {REQUIRED.map(([key, label, placeholder]) => (
                  <Field key={key} label={label} error={errors[`${i}.${key}`]}>
                    {(p) => <input {...p} className="input" placeholder={placeholder} maxLength={key === 'medicineName' ? 120 : 80} value={it[key]} onChange={(e) => setItem(i, key, e.target.value)} />}
                  </Field>
                ))}
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={form.items.length === 1}
                  aria-label={`Remove medicine ${i + 1}`}
                  onClick={() => update({ ...form, items: form.items.filter((_, j) => j !== i) })}
                >
                  Remove
                </Button>
                <div className="full">
                  <Field label="Instructions (optional)">
                    {(p) => <input {...p} className="input" placeholder="Take after meals" maxLength={500} value={it.instructions} onChange={(e) => setItem(i, 'instructions', e.target.value)} />}
                  </Field>
                </div>
              </fieldset>
            ))}
            <div>
              <Button variant="secondary" disabled={form.items.length >= 30} onClick={() => update({ ...form, items: [...form.items, emptyItem()] })}>
                + Add medicine
              </Button>
            </div>
            <Field label="Practitioner instructions (optional)" hint="Shown to the patient with the prescription.">
              {(p) => <textarea {...p} className="textarea" maxLength={2000} value={form.notes} onChange={(e) => update({ ...form, notes: e.target.value })} />}
            </Field>
            <div className="row">
              <Button type="submit" loading={saving}>
                Save &amp; review
              </Button>
              <Button variant="ghost" disabled={saving} onClick={() => saveDraft(false)}>
                Save draft
              </Button>
            </div>
          </form>
          <aside className="card card-mint sticky stack" style={{ gap: 14 }}>
            <h2 className="h3">Consultation context</h2>
            <dl className="dl">
              <dt>Patient</dt>
              <dd>{a.patientName}</dd>
              <dt>Date</dt>
              <dd>{fmtDate(a.startTime)}</dd>
              <dt>Prescription</dt>
              <dd>{saved ? <StatusBadge status="DRAFT" /> : 'Not saved yet'}</dd>
            </dl>
            <p className="hint">Drafts are only visible to you. The patient can see the prescription once you finalize it.</p>
          </aside>
        </div>
      ) : (
        <div className="stack" style={{ gap: 16, maxWidth: 860 }}>
          <Alert type="info">Review carefully. Once finalized, the prescription is locked and shared with the patient.</Alert>
          <RxDocument p={saved} />
          <div className="row">
            <Button variant="secondary" onClick={() => setStep('draft')}>
              Back to edit
            </Button>
            <Button onClick={() => setConfirm(true)}>Finalize prescription</Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirm}
        title="Finalize this prescription?"
        confirmLabel="Finalize & share"
        loading={finalizing}
        onConfirm={finalize}
        onCancel={() => setConfirm(false)}
      >
        Finalized prescriptions can't be edited. {a.patientName} will be able to view it right away.
      </ConfirmDialog>
    </>
  );
}
