import { useMemo, useState } from 'react';
import { Button, Field, useToast } from '../components.jsx';
import {
  VITALS_MONITORING_LOG,
  evaluateVitalStatus,
  filterVitals,
} from '../patientDashboardData.ts';

const METRICS_EMBLEM_SRC = '/assets/aistudio/image_53e8af43.png';

/**
 * Patient Health Metrics component:
 * Displays a 5-item list of recent vitals (Blood Pressure, Heart Rate, Glucose,
 * SpO2, Temperature) with live clinical status badges for abnormal readings,
 * category filtering, and an inline reading logger.
 */
export default function PatientHealthMetrics() {
  const toast = useToast();
  const [vitals, setVitals] = useState(VITALS_MONITORING_LOG);
  const [filterMode, setFilterMode] = useState('all');
  const [showLogger, setShowLogger] = useState(false);
  const [selectedId, setSelectedId] = useState(VITALS_MONITORING_LOG[0].id);
  const [primaryInput, setPrimaryInput] = useState('');
  const [secondaryInput, setSecondaryInput] = useState('');
  const [formError, setFormError] = useState('');
  const [emblemFailed, setEmblemFailed] = useState(false);

  const abnormalCount = useMemo(
    () => vitals.filter((v) => evaluateVitalStatus(v).isAbnormal).length,
    [vitals],
  );
  const normalCount = vitals.length - abnormalCount;
  const visibleVitals = useMemo(
    () => filterVitals(vitals, filterMode),
    [vitals, filterMode],
  );

  const activeMetric = vitals.find((v) => v.id === selectedId) ?? vitals[0];

  const openLogger = () => {
    setFormError('');
    setPrimaryInput('');
    setSecondaryInput('');
    setShowLogger((prev) => !prev);
  };

  const handleLogReading = (e) => {
    e.preventDefault();
    const num = Number(primaryInput);
    if (!Number.isFinite(num) || num <= 0) {
      setFormError(`Enter a valid numeric ${activeMetric.metric.toLowerCase()} value.`);
      return;
    }

    let secNum;
    if (activeMetric.type === 'bp') {
      secNum = Number(secondaryInput);
      if (!Number.isFinite(secNum) || secNum <= 0) {
        setFormError('Enter both systolic and diastolic blood pressure values.');
        return;
      }
      if (num < 50 || num > 260 || secNum < 30 || secNum > 160) {
        setFormError('Blood pressure must be within physiological limits (50–260 / 30–160 mmHg).');
        return;
      }
    } else if (activeMetric.type === 'spo2' && (num < 50 || num > 100)) {
      setFormError('SpO₂ must be between 50% and 100%.');
      return;
    } else if (activeMetric.type === 'temp' && (num < 90 || num > 110)) {
      setFormError('Temperature must be between 90.0 °F and 110.0 °F.');
      return;
    } else if (activeMetric.type === 'hr' && (num < 30 || num > 220)) {
      setFormError('Heart rate must be between 30 and 220 bpm.');
      return;
    } else if (activeMetric.type === 'glucose' && (num < 30 || num > 500)) {
      setFormError('Glucose must be between 30 and 500 mg/dL.');
      return;
    }

    const formatted =
      activeMetric.type === 'bp'
        ? `${Math.round(num)} / ${Math.round(secNum)} ${activeMetric.unit}`
        : activeMetric.type === 'temp'
          ? `${num.toFixed(1)} ${activeMetric.unit}`
          : `${Math.round(num)} ${activeMetric.unit}`;

    const evaluation = evaluateVitalStatus({
      type: activeMetric.type,
      value: num,
      secondaryValue: secNum,
    });

    setVitals((prev) =>
      prev.map((item) =>
        item.id === activeMetric.id
          ? {
              ...item,
              value: num,
              secondaryValue: secNum,
              reading: formatted,
              recorded: 'Just now',
              status: evaluation.label,
            }
          : item,
      ),
    );
    setFormError('');
    setPrimaryInput('');
    setSecondaryInput('');
    setShowLogger(false);
    toast(`${activeMetric.metric} updated to ${formatted}.`);
  };

  return (
    <section className="card stack" style={{ gap: 16 }} aria-labelledby="health-metrics-heading">
      <div className="metrics-head">
        <div className="row" style={{ gap: 12, flexWrap: 'nowrap', alignItems: 'center' }}>
          {!emblemFailed && (
            <img
              src={METRICS_EMBLEM_SRC}
              alt="Patient health monitoring emblem"
              className="metrics-emblem"
              referrerPolicy="no-referrer"
              onError={() => setEmblemFailed(true)}
            />
          )}
          <div className="stack" style={{ gap: 2 }}>
            <p className="eyebrow">Remote monitoring</p>
            <h2 id="health-metrics-heading" className="h2">
              Patient Health Metrics
            </h2>
          </div>
        </div>
        <Button size="sm" variant="secondary" onClick={openLogger} aria-expanded={showLogger}>
          {showLogger ? 'Close' : 'Log reading'}
        </Button>
      </div>

      <div className="metrics-controls">
        <div className="tabs" role="group" aria-label="Filter patient vitals" style={{ marginBottom: 0 }}>
          {[
            ['all', `All (${vitals.length})`],
            ['abnormal', `Abnormal (${abnormalCount})`],
            ['normal', `Normal (${normalCount})`],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              className="tab"
              aria-pressed={filterMode === key}
              onClick={() => setFilterMode(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="hint mono">
          {abnormalCount > 0 ? `${abnormalCount} reading${abnormalCount === 1 ? '' : 's'} flagged` : 'All vitals in range'}
        </span>
      </div>

      {showLogger && (
        <form className="metrics-logger" onSubmit={handleLogReading} noValidate>
          <div className="metrics-logger-grid">
            <Field label="Vital metric">
              {(props) => (
                <select
                  {...props}
                  className="select"
                  value={selectedId}
                  onChange={(e) => {
                    setSelectedId(e.target.value);
                    setFormError('');
                    setPrimaryInput('');
                    setSecondaryInput('');
                  }}
                >
                  {vitals.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.metric} ({v.unit})
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={activeMetric.type === 'bp' ? 'Systolic (mmHg)' : `Reading (${activeMetric.unit})`}>
              {(props) => (
                <input
                  {...props}
                  className="input"
                  type="number"
                  step={activeMetric.type === 'temp' ? '0.1' : '1'}
                  placeholder={activeMetric.type === 'bp' ? 'e.g. 118' : `e.g. ${activeMetric.value}`}
                  value={primaryInput}
                  onChange={(e) => setPrimaryInput(e.target.value)}
                />
              )}
            </Field>
            {activeMetric.type === 'bp' && (
              <Field label="Diastolic (mmHg)">
                {(props) => (
                  <input
                    {...props}
                    className="input"
                    type="number"
                    step="1"
                    placeholder="e.g. 76"
                    value={secondaryInput}
                    onChange={(e) => setSecondaryInput(e.target.value)}
                  />
                )}
              </Field>
            )}
          </div>
          {formError && <p className="field-error" role="alert">{formError}</p>}
          <div className="row" style={{ gap: 8 }}>
            <Button type="submit" size="sm">
              Save reading
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setShowLogger(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      <div className="clinical-list" role="list" aria-label="Recent vital readings">
        {visibleVitals.length === 0 ? (
          <p className="muted" style={{ padding: '12px 0' }}>
            No vitals match this filter.
          </p>
        ) : (
          visibleVitals.map((vital) => {
            const evalResult = evaluateVitalStatus(vital);
            return (
              <div key={vital.id} className="clinical-row" role="listitem">
                <div className="stack" style={{ gap: 3, minWidth: 0 }}>
                  <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                    <span className="clinical-name">{vital.metric}</span>
                    {evalResult.isAbnormal && (
                      <span
                        className={`vital-badge vital-badge-${evalResult.severity}`}
                        aria-label={`${vital.metric} status: ${evalResult.label}`}
                      >
                        {evalResult.label}
                      </span>
                    )}
                  </div>
                  <span className="hint">
                    {vital.reference} · <span className="mono">{vital.recorded}</span>
                  </span>
                  {evalResult.isAbnormal && evalResult.guidance && (
                    <span className="vital-guidance">{evalResult.guidance}</span>
                  )}
                </div>
                <div className="clinical-right">
                  <span
                    className={`mono clinical-value${evalResult.isAbnormal ? ` is-${evalResult.severity}` : ''}`}
                  >
                    {vital.reading}
                  </span>
                  {!evalResult.isAbnormal && <span className="hint">Normal</span>}
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
