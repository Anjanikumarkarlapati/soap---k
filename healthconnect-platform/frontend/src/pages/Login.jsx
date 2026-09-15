import { useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { Alert, Button, Field, Logo, Orbit } from '../components.jsx';

const DEMO_ACCOUNTS = [
  ['Patient', 'alex.morgan@healthconnect.dev'],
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
        <span className="brand">
          <Logo /> HealthConnect
        </span>
        <div className="stack" style={{ gap: 20 }}>
          <h1 className="display">
            Care You Can Trust,
            <br />
            Wherever You Are
          </h1>
          <p className="lead" style={{ maxWidth: 470 }}>
            Book verified practitioners, meet in a private virtual room and receive digital prescriptions — all in one secure place.
          </p>
        </div>
        <div className="row spread" style={{ alignItems: 'end' }}>
          <div className="row" style={{ gap: 8 }}>
            <span className="chip" style={{ borderColor: 'var(--green-900)', color: 'var(--green-900)' }}>
              Encrypted sessions
            </span>
            <span className="chip" style={{ borderColor: 'var(--green-900)', color: 'var(--green-900)' }}>
              Verified practitioners
            </span>
          </div>
          <Orbit size={230} />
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

          {import.meta.env.DEV && isLogin && (
            <div className="card card-mint stack" style={{ padding: 18 }}>
              <p className="label">Demo accounts · development only</p>
              <div className="row" style={{ gap: 8 }}>
                {DEMO_ACCOUNTS.map(([role, email]) => (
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
