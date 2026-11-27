import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Alert, Button, ErrorState, Skeleton } from '../components.jsx';

const ANALYZER_EMBLEM = '/assets/aistudio/image_cef07311.png';

const REPORT_FILTERS = [
  ['ALL', 'All reports'],
  ['X-RAY', 'X-Rays'],
  ['LAB', 'Labs'],
  ['VITALS', 'Vitals & Emergency'],
];

const QUICK_PROMPTS = [
  {
    id: 'emergency-exact',
    label: 'Emergency exact medicine',
    emergency: true,
    text: 'Emergency situation: analyze my full 5-week X-ray reports, labs, allergies, and previous prescriptions and output the single exact medicine considered for immediate use.',
  },
  {
    id: 'xray-trend',
    label: 'Review X-ray & prior Rx',
    emergency: false,
    text: 'Compare my X-ray reports across the past 5 weeks with my prior prescriptions and identify the exact medicine to consider next.',
  },
  {
    id: 'allergy-safety',
    label: 'Check allergy & interactions',
    emergency: false,
    text: 'Check my documented allergies against all prior prescriptions and recommend the single safest exact medicine for symptom relief.',
  },
];

function urgencyBadgeClass(level) {
  if (level === 'EMERGENCY') return 'rx-urgency rx-urgency-emergency';
  if (level === 'URGENT') return 'rx-urgency rx-urgency-urgent';
  return 'rx-urgency rx-urgency-routine';
}

function categoryTagClass(cat) {
  if (cat === 'X-RAY') return 'report-tag report-tag-xray';
  if (cat === 'EMERGENCY_NOTE') return 'report-tag report-tag-emergency';
  if (cat === 'LAB') return 'report-tag report-tag-lab';
  return 'report-tag report-tag-vitals';
}

export default function PrescriptionAnalyzerChat({
  patientId: fixedPatientId = null,
  prescriptionId = null,
  prescriptions = [],
  variant = 'full', // 'full' on /prescriptions, 'description' inside /prescriptions/:id
}) {
  const { user } = useAuth();
  const isClinician = user.role === 'PRACTITIONER' || user.role === 'ADMIN';

  const [roster, setRoster] = useState([]);
  const [selectedPatientId, setSelectedPatientId] = useState(
    fixedPatientId || (isClinician ? 'pat-priya' : user.id),
  );
  const [history, setHistory] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState(null);

  const [reportFilter, setReportFilter] = useState('ALL');
  const [expandedReportId, setExpandedReportId] = useState(null);
  const [emergencyMode, setEmergencyMode] = useState(false);

  const [input, setInput] = useState('');
  const [messages, setMessages] = useState([]);
  const [latestAnalysis, setLatestAnalysis] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [chatError, setChatError] = useState(null);
  const [emblemFailed, setEmblemFailed] = useState(false);

  const activePatientId = fixedPatientId || (isClinician ? selectedPatientId : user.id);

  useEffect(() => {
    if (!isClinician || fixedPatientId) return;
    let alive = true;
    api('/api/patients/roster')
      .then((list) => {
        if (!alive) return;
        setRoster(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        /* roster optional fallback */
      });
    return () => {
      alive = false;
    };
  }, [isClinician, fixedPatientId]);

  useEffect(() => {
    let alive = true;
    setHistoryLoading(true);
    setHistoryError(null);
    const endpoint =
      user.role === 'PATIENT'
        ? '/api/patients/me/medical-history'
        : `/api/patients/${encodeURIComponent(activePatientId)}/medical-history`;

    api(endpoint)
      .then((data) => {
        if (!alive) return;
        setHistory(data);
        setExpandedReportId(data?.reports?.[0]?.id ?? null);
        setMessages([]);
        setLatestAnalysis(null);
        setChatError(null);
      })
      .catch((err) => {
        if (!alive) return;
        setHistoryError(err);
      })
      .finally(() => {
        if (alive) setHistoryLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [activePatientId, user.role]);

  const filteredReports = useMemo(() => {
    const reports = history?.reports ?? [];
    if (reportFilter === 'ALL') return reports;
    if (reportFilter === 'VITALS') {
      return reports.filter((r) => r.category === 'VITALS' || r.category === 'EMERGENCY_NOTE');
    }
    return reports.filter((r) => r.category === reportFilter);
  }, [history, reportFilter]);

  const xrayCount = useMemo(
    () => (history?.reports ?? []).filter((r) => r.category === 'X-RAY').length,
    [history],
  );

  const patientRxCount = useMemo(() => {
    if (!Array.isArray(prescriptions)) return 0;
    return prescriptions.filter((p) => p.patientId === activePatientId).length;
  }, [prescriptions, activePatientId]);

  const submitQuery = async (rawText, overrideEmergency = null) => {
    const text = rawText.trim();
    if (!text || analyzing) return;

    const useEmergency = overrideEmergency !== null ? overrideEmergency : emergencyMode;
    if (overrideEmergency !== null) setEmergencyMode(overrideEmergency);

    const priorTurns = messages.slice(-8).map((m) => ({ role: m.role, text: m.text }));
    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
      emergency: useEmergency,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setChatError(null);
    setAnalyzing(true);

    try {
      const result = await api('/api/prescriptions/analyze', {
        method: 'POST',
        body: {
          message: text,
          patientId: activePatientId,
          prescriptionId: prescriptionId || undefined,
          emergencyMode: useEmergency,
          conversation: priorTurns,
        },
      });
      setLatestAnalysis(result);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: result.assistantReply,
          exactMedicine: result.exactMedicine,
          urgencyLevel: result.urgencyLevel,
          citedCount: result.citedEvidence?.length ?? 0,
        },
      ]);
    } catch (err) {
      setChatError(err.message || 'Unable to run prescription analysis right now.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    submitQuery(input);
  };

  return (
    <section
      className={`analyzer-shell${variant === 'description' ? ' analyzer-shell-embedded' : ''}`}
      aria-labelledby="rx-analyzer-heading"
    >
      <header className="analyzer-header">
        <div className="row" style={{ gap: 14, alignItems: 'center', flexWrap: 'nowrap' }}>
          {!emblemFailed && (
            <img
              src={ANALYZER_EMBLEM}
              alt="HealthConnect Clinical Analyzer emblem"
              className="analyzer-emblem"
              referrerPolicy="no-referrer"
              onError={() => setEmblemFailed(true)}
            />
          )}
          <div className="stack" style={{ gap: 4 }}>
            <p className="eyebrow">
              {variant === 'description'
                ? 'Prescription clinical description & decision support'
                : 'AI Prescription Analyzer'}
            </p>
            <h2 id="rx-analyzer-heading" className="h2">
              {variant === 'description'
                ? 'Clinical History Analyzer & Exact Medicine Chatbot'
                : 'Longitudinal Prescription Analyzer & Chatbot'}
            </h2>
            {history && (
              <p className="meta-inline">
                <span className="mono">{history.reports.length} reports</span>
                <span aria-hidden="true">·</span>
                <span className="mono">{history.spanWeeks} weeks history</span>
                <span aria-hidden="true">·</span>
                <span className="mono">{xrayCount} X-ray{xrayCount === 1 ? '' : 's'}</span>
                {patientRxCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="mono">{patientRxCount} prior Rx</span>
                  </>
                )}
              </p>
            )}
          </div>
        </div>

        <div className="analyzer-header-controls">
          {isClinician && !fixedPatientId && roster.length > 0 && (
            <div className="analyzer-patient-select">
              <label className="sr-only" htmlFor="analyzer-patient-picker">
                Select demo patient history
              </label>
              <select
                id="analyzer-patient-picker"
                className="select"
                value={selectedPatientId}
                onChange={(e) => setSelectedPatientId(e.target.value)}
              >
                {roster.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.spanWeeks}w · {p.reportCount} reports)
                  </option>
                ))}
              </select>
            </div>
          )}
          <button
            type="button"
            className={`emergency-toggle${emergencyMode ? ' is-active' : ''}`}
            aria-pressed={emergencyMode}
            onClick={() => setEmergencyMode((v) => !v)}
          >
            {emergencyMode ? 'Emergency Mode: ON' : 'Emergency Mode'}
          </button>
        </div>
      </header>

      {historyLoading ? (
        <Skeleton lines={3} height={96} />
      ) : historyError ? (
        <ErrorState error={historyError} />
      ) : (
        <div className="analyzer-grid">
          {/* Left column: 5+ week longitudinal clinical record (X-rays, labs, allergies, emergency plan) */}
          <div className="analyzer-history stack" style={{ gap: 14 }}>
            {history && (
              <>
                <div className="analyzer-profile-strip">
                  <div className="stack" style={{ gap: 2 }}>
                    <span className="label">Patient under review</span>
                    <strong className="analyzer-patient-name">
                      {history.patientName} · {history.age}y {history.sex} · Blood {history.bloodGroup}
                    </strong>
                    <span className="muted" style={{ fontSize: 13.5 }}>
                      {history.primaryCondition}
                    </span>
                  </div>
                </div>

                {history.allergies.length > 0 && (
                  <div className="allergy-guard" role="note" aria-label="Documented drug allergies">
                    <span className="allergy-guard-title">Allergy &amp; Contraindication Guardrail</span>
                    <p className="allergy-guard-text">{history.allergies.join(' · ')}</p>
                  </div>
                )}

                <div className="emergency-protocol-box">
                  <span className="label">Emergency triage protocol</span>
                  <p className="muted" style={{ fontSize: 13.5, marginTop: 4 }}>
                    {history.emergencyProtocol}
                  </p>
                  <p className="hint mono" style={{ marginTop: 6 }}>
                    Emergency contact: {history.emergencyContact}
                  </p>
                </div>

                <div className="row spread" style={{ alignItems: 'center', gap: 8 }}>
                  <h3 className="h3" style={{ fontSize: 16 }}>
                    5-Week Reports &amp; X-Ray Timeline
                  </h3>
                  <span className="hint mono">{history.spanDays} days covered</span>
                </div>

                <div className="tabs analyzer-filter-tabs" role="group" aria-label="Filter clinical reports">
                  {REPORT_FILTERS.map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className="tab"
                      aria-pressed={reportFilter === key}
                      onClick={() => setReportFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="report-timeline" aria-label="Longitudinal medical reports">
                  {filteredReports.map((rep) => {
                    const isOpen = expandedReportId === rep.id;
                    return (
                      <article
                        key={rep.id}
                        className={`report-item${rep.abnormalFlag ? ' is-flagged' : ''}`}
                      >
                        <button
                          type="button"
                          className="report-item-trigger"
                          aria-expanded={isOpen}
                          onClick={() => setExpandedReportId(isOpen ? null : rep.id)}
                        >
                          <div className="stack" style={{ gap: 4, textAlign: 'left', minWidth: 0 }}>
                            <div className="row" style={{ gap: 8 }}>
                              <span className="hint mono">Wk {rep.weekNumber} · {rep.date}</span>
                              <span className={categoryTagClass(rep.category)}>{rep.category.replace('_', ' ')}</span>
                              {rep.abnormalFlag && <span className="report-flag-text">Flagged</span>}
                            </div>
                            <span className="report-item-title">{rep.title}</span>
                            <span className="muted" style={{ fontSize: 13.5 }}>{rep.summary}</span>
                          </div>
                          <span className="report-chevron" aria-hidden="true">
                            {isOpen ? '−' : '+'}
                          </span>
                        </button>
                        {isOpen && (
                          <div className="report-item-body">
                            <p className="report-findings">{rep.findings}</p>
                            <p className="hint" style={{ marginTop: 6 }}>{rep.facility}</p>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Right column: Exact Medicine Visualization + Embedded Clinical Chatbot */}
          <div className="analyzer-chat-col stack" style={{ gap: 14 }}>
            {/* Exact Medicine Considered Visualization Panel */}
            <div className="decision-card" aria-live="polite" data-testid="exact-medicine-panel">
              {latestAnalysis ? (
                <div className="stack" style={{ gap: 12 }}>
                  <div className="row spread" style={{ alignItems: 'center' }}>
                    <span className="label">Exact medicine considered for use</span>
                    <span className={urgencyBadgeClass(latestAnalysis.urgencyLevel)}>
                      {latestAnalysis.urgencyLevel}
                    </span>
                  </div>
                  <div className="decision-medicine-head">
                    <h3 className="decision-medicine-name">{latestAnalysis.exactMedicine.name}</h3>
                    <span className="hint mono">
                      Analyzed {latestAnalysis.analyzedReportCount} reports ({latestAnalysis.historySpanWeeks}w) ·{' '}
                      {latestAnalysis.analyzedPrescriptionCount} prior Rx
                    </span>
                  </div>

                  <dl className="decision-dosage-grid">
                    <div>
                      <dt>Dosage</dt>
                      <dd className="mono">{latestAnalysis.exactMedicine.dosage}</dd>
                    </div>
                    <div>
                      <dt>Frequency</dt>
                      <dd>{latestAnalysis.exactMedicine.frequency}</dd>
                    </div>
                    <div>
                      <dt>Duration</dt>
                      <dd className="mono">{latestAnalysis.exactMedicine.duration}</dd>
                    </div>
                    <div>
                      <dt>Route</dt>
                      <dd>{latestAnalysis.exactMedicine.route}</dd>
                    </div>
                  </dl>

                  <div className="decision-safety-check">
                    <span className="label">Allergy &amp; interaction check</span>
                    <p style={{ fontSize: 14, marginTop: 3 }}>{latestAnalysis.allergyAndInteractionCheck}</p>
                  </div>

                  <div>
                    <span className="label">Clinical rationale</span>
                    <p className="muted" style={{ fontSize: 14, marginTop: 3 }}>{latestAnalysis.clinicalRationale}</p>
                  </div>

                  {latestAnalysis.citedEvidence?.length > 0 && (
                    <div>
                      <span className="label">Cited X-rays &amp; prior prescriptions</span>
                      <ul className="decision-list">
                        {latestAnalysis.citedEvidence.map((ev, i) => (
                          <li key={i}>{ev}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {latestAnalysis.emergencyActions?.length > 0 && (
                    <div className="decision-emergency-box">
                      <span className="label">Emergency &amp; verification actions</span>
                      <ul className="decision-list">
                        {latestAnalysis.emergencyActions.map((act, i) => (
                          <li key={i}>{act}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                <div className="stack" style={{ gap: 8 }}>
                  <div className="row spread">
                    <span className="label">Exact medicine output</span>
                    <span className="hint mono">Ready · 5+ week context loaded</span>
                  </div>
                  <p className="decision-placeholder-title">
                    Ask the chatbot below to identify the exact medicine considered for use.
                  </p>
                  <p className="muted" style={{ fontSize: 14 }}>
                    The analyzer cross-checks every X-ray report, lab result, documented allergy, and prior prescription from the past 5+ weeks before outputting a single medication recommendation and emergency triage steps.
                  </p>
                </div>
              )}
            </div>

            {/* Interactive Chatbot Visualization */}
            <div className="chat-panel">
              <div className="chat-panel-head">
                <h3 className="h3" style={{ fontSize: 16 }}>
                  Clinical Decision Chatbot
                </h3>
                <span className="hint">Grounded in X-ray &amp; Rx history</span>
              </div>

              <div className="chat-prompts" aria-label="Suggested clinical analysis prompts">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    className={`chat-prompt-btn${q.emergency ? ' is-emergency' : ''}`}
                    disabled={analyzing}
                    onClick={() => submitQuery(q.text, q.emergency)}
                  >
                    {q.label}
                  </button>
                ))}
              </div>

              <div className="chat-transcript" role="log" aria-live="polite" aria-label="Prescription analyzer conversation">
                {messages.length === 0 ? (
                  <div className="chat-empty">
                    <p className="muted" style={{ fontSize: 14 }}>
                      Select a quick scenario above or describe symptoms, an emergency flare-up, or a medication question to analyze{' '}
                      <strong>{history?.patientName ?? 'this patient'}</strong>&apos;s 5-week record.
                    </p>
                  </div>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className={`chat-bubble chat-bubble-${m.role}`}>
                      <div className="row spread" style={{ gap: 8, marginBottom: 4 }}>
                        <span className="chat-sender">
                          {m.role === 'user' ? 'Clinical query' : 'Prescription Analyzer'}
                        </span>
                        {m.emergency && <span className="chat-tag-emergency">Emergency</span>}
                        {m.exactMedicine && (
                          <span className="chat-tag-medicine mono">
                            Exact Rx: {m.exactMedicine.name}
                          </span>
                        )}
                      </div>
                      <p className="chat-text">{m.text}</p>
                    </div>
                  ))
                )}
                {analyzing && (
                  <div className="chat-bubble chat-bubble-assistant">
                    <div className="row" style={{ gap: 8 }}>
                      <span className="spinner" aria-hidden="true" />
                      <span className="muted" style={{ fontSize: 14 }}>
                        Analyzing 5-week X-ray reports, allergies, and prior prescriptions…
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {chatError && (
                <div style={{ padding: '0 16px 12px' }}>
                  <Alert type="error">{chatError}</Alert>
                </div>
              )}

              <form className="chat-composer" onSubmit={handleFormSubmit}>
                <label className="sr-only" htmlFor={`analyzer-input-${variant}`}>
                  Ask the prescription analyzer chatbot
                </label>
                <input
                  id={`analyzer-input-${variant}`}
                  className="input"
                  placeholder={
                    emergencyMode
                      ? 'Describe emergency symptoms (e.g. sudden wheezing, SpO2 92%, acute pain)…'
                      : 'Ask for exact medicine recommendation based on X-rays & prior Rx…'
                  }
                  maxLength={1000}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={analyzing}
                />
                <Button type="submit" loading={analyzing} disabled={!input.trim()}>
                  {analyzing ? 'Analyzing…' : 'Analyze'}
                </Button>
              </form>
              <p className="chat-disclaimer">
                Decision-support analysis only. Confirm emergency medication dosing with a licensed practitioner; call <span className="mono">112 / 108</span> for life-threatening emergencies in India.
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
