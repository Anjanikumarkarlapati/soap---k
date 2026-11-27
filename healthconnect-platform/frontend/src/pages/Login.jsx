import { useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { Alert, BrandWordmark, Button, Field } from '../components.jsx';
import { CLINIC_IMAGES, INDIA_CONTACT } from '../indiaConfig.js';
import { DEMO_PATIENT_PROFILES } from '../patientDashboardData.ts';

const DEMO_STAFF_ACCOUNTS = [
  ['Practitioner', 'meera.iyer@healthconnect.dev'],
  ['Admin', 'admin@healthconnect.dev'],
];

export default function Login() {
  const { user, login, register } = useAuth();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  if (user && !loading) return <Navigate to={location.state?.from || '/'} replace />;

  const isLogin = mode === 'login';
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const switchMode = () => {
    setMode(isLogin ? 'register' : 'login');
    setErrors({});
    setError(null);
  };

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    const next = {};
    if (!isLogin && !form.name.trim()) next.name = 'Enter your full name.';
    if (!/^\S+@\S+\.\S+$/.test(form.email)) next.email = 'Enter a valid email address.';
    if (isLogin && !form.password) next.password = 'Enter your password.';
    if (!isLogin && form.password.length < 8) next.password = 'Use at least 8 characters.';
    setErrors(next);
    if (Object.keys(next).length) return;

    setLoading(true);
    try {
      if (isLogin) await login(form.email.trim(), form.password);
      else await register(form.name.trim(), form.email.trim(), form.password);
      navigate(location.state?.from || '/', { replace: true });
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  return (
    <div className="auth">
      <section className="auth-hero">
        <div className="row spread" style={{ alignItems: 'center' }}>
          <span className="brand">
            <BrandWordmark size={30} />
          </span>
          <span className="meta-inline">Bengaluru, India · IST</span>
        </div>

        <div className="stack" style={{ gap: 18 }}>
          <h1 className="display">
            Clinical care you can trust, wherever you are.
          </h1>
          <p className="lead" style={{ maxWidth: 490 }}>
            Book verified specialists across India, join private video consultations, and receive digital prescriptions in one encrypted clinical workspace.
          </p>
          <p className="meta-inline">
            <span>Encrypted video sessions</span>
            <span aria-hidden="true">·</span>
            <span>Verified specialists</span>
            <span aria-hidden="true">·</span>
            <span>Digital prescriptions</span>
          </p>
        </div>

        <figure className="hero-media">
          {!heroImgFailed ? (
            <img
              src={CLINIC_IMAGES.hero}
              alt="Doctor conducting a sunlit virtual consultation from the HealthConnect India clinic studio in Bengaluru"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
            />
          ) : (
            <div className="media-fallback">HealthConnect India Virtual Consultation Studio</div>
          )}
        </figure>

        <div className="auth-contact">
          <div>
            <p className="label">India Care Headquarters</p>
            <p className="auth-contact-line">
              {INDIA_CONTACT.addressLine1}, {INDIA_CONTACT.addressLine2}
            </p>
          </div>
          <div>
            <p className="label">24×7 Support Desk</p>
            <p className="auth-contact-line mono">
              {INDIA_CONTACT.phone} · {INDIA_CONTACT.tollFree}
            </p>
          </div>
        </div>
      </section>

      <section className="auth-panel">
        <form className="auth-form" onSubmit={submit} noValidate>
          <div className="stack" style={{ gap: 8 }}>
            <p className="eyebrow">{isLogin ? 'Welcome back' : 'New to HealthConnect'}</p>
            <h2 className="h1">{isLogin ? 'Sign in' : 'Create your account'}</h2>
          </div>

          {params.get('expired') && <Alert type="warn">For your security, your session ended. Please sign in again.</Alert>}
          {error && <Alert type="error">{error}</Alert>}

          {!isLogin && (
            <Field label="Full name" error={errors.name}>
              {(p) => <input {...p} className="input" autoComplete="name" value={form.name} onChange={set('name')} maxLength={100} />}
            </Field>
          )}
          <Field label="Email" error={errors.email}>
            {(p) => <input {...p} className="input" type="email" autoComplete="email" value={form.email} onChange={set('email')} />}
          </Field>
          <Field label="Password" error={errors.password} hint={isLogin ? undefined : 'At least 8 characters.'}>
            {(p) => (
              <input
                {...p}
                className="input"
                type="password"
                autoComplete={isLogin ? 'current-password' : 'new-password'}
                value={form.password}
                onChange={set('password')}
                maxLength={100}
              />
            )}
          </Field>

          <Button type="submit" size="lg" className="btn-block" loading={loading}>
            {loading ? (isLogin ? 'Signing in…' : 'Creating account…') : isLogin ? 'Sign in' : 'Create account'}
          </Button>

          <p className="muted" style={{ textAlign: 'center' }}>
            {isLogin ? 'New patient? ' : 'Already have an account? '}
            <button type="button" className="link-btn" onClick={switchMode}>
              {isLogin ? 'Create an account' : 'Sign in'}
            </button>
          </p>

          {isLogin && (
            <div className="card card-mint stack" style={{ padding: 16, gap: 10 }} data-testid="demo-patient-panel">
              <div className="row spread">
                <p className="label">Demo patient accounts (5+ wk history)</p>
                <span className="hint mono">HealthConnect#2026</span>
              </div>
              <div className="demo-account-list">
                {DEMO_PATIENT_PROFILES.map((patient) => {
                  const selected = form.email === patient.email;
                  return (
                    <button
                      key={patient.email}
                      type="button"
                      className={`demo-account-btn${selected ? ' is-selected' : ''}`}
                      onClick={() => setForm({ name: '', email: patient.email, password: 'HealthConnect#2026' })}
                      data-testid={`demo-patient-${patient.id}`}
                    >
                      <span className="demo-account-head">
                        <span className="demo-account-name">{patient.name}</span>
                        <span className="demo-account-tags mono">
                          {patient.memberId} · {patient.age}{patient.sex[0]} · {patient.bloodGroup} · {patient.city}
                        </span>
                      </span>
                      <span className="demo-account-meta">{patient.clinicalSummary}</span>
                    </button>
                  );
                })}
              </div>

              {(() => {
                const preview =
                  DEMO_PATIENT_PROFILES.find((p) => p.email === form.email) || DEMO_PATIENT_PROFILES[0];
                return (
                  <dl className="demo-patient-preview" aria-label="Selected demo patient details" data-testid="demo-patient-details">
                    <div>
                      <dt>Phone &amp; DOB</dt>
                      <dd className="mono">
                        {preview.phone} · {preview.dateOfBirth}
                      </dd>
                    </div>
                    <div>
                      <dt>Primary doctor</dt>
                      <dd>{preview.primaryDoctor}</dd>
                    </div>
                    <div>
                      <dt>Allergies</dt>
                      <dd>{preview.allergies}</dd>
                    </div>
                    <div>
                      <dt>Emergency contact</dt>
                      <dd>{preview.emergencyContact}</dd>
                    </div>
                  </dl>
                );
              })()}

              <div className="row" style={{ gap: 8, paddingTop: 6, borderTop: '1px solid rgba(31, 71, 34, 0.12)' }}>
                <span className="hint">Staff:</span>
                {DEMO_STAFF_ACCOUNTS.map(([role, email]) => (
                  <Button key={role} size="sm" variant="secondary" onClick={() => setForm({ name: '', email, password: 'HealthConnect#2026' })}>
                    {role}
                  </Button>
                ))}
              </div>
            </div>
          )}
          <p className="hint" style={{ textAlign: 'center' }}>
            Practitioner and administrator accounts are issued by HealthConnect.
          </p>
        </form>
      </section>
    </div>
  );
}
