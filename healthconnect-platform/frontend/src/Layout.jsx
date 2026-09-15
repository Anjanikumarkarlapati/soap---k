import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { Avatar, Button, ButtonLink, Logo } from './components.jsx';

const NAV = {
  PATIENT: [
    ['/', 'Home'],
    ['/find', 'Find Practitioner'],
    ['/appointments', 'Appointments'],
    ['/prescriptions', 'Prescriptions'],
    ['/profile', 'Profile'],
  ],
  PRACTITIONER: [
    ['/', 'Dashboard'],
    ['/appointments', 'Schedule'],
    ['/availability', 'Availability'],
    ['/consultations', 'Consultations'],
    ['/prescriptions', 'Prescriptions'],
    ['/profile', 'Profile'],
  ],
  ADMIN: [
    ['/', 'Dashboard'],
    ['/admin/patients', 'Patients'],
    ['/admin/practitioners', 'Practitioners'],
    ['/admin/appointments', 'Appointments'],
    ['/admin/system', 'System'],
  ],
};

const ROLE = { PATIENT: 'Patient', PRACTITIONER: 'Practitioner', ADMIN: 'Administrator' };

export default function Layout() {
  const { user, logout } = useAuth();
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <header className="site-header">
        <div className="header-inner">
          <Link to="/" className="brand">
            <Logo /> HealthConnect
          </Link>
          <nav className="nav" aria-label="Primary">
            {NAV[user.role].map(([to, label]) => (
              <NavLink key={to} to={to} end={to === '/'}>
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="header-actions">
            {user.role === 'PATIENT' && (
              <ButtonLink to="/find" size="sm" className="hide-sm">
                Book a consultation
              </ButtonLink>
            )}
            <div className="user-chip">
              <Avatar name={user.name} size="sm" />
              <div className="user-meta">
                <span>{user.name}</span>
                <span className="label">{ROLE[user.role]}</span>
              </div>
            </div>
            <Button variant="ghost" size="sm" onClick={logout}>
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <main id="main" className="page">
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="footer-inner">
          <div className="stack" style={{ gap: 16 }}>
            <span className="brand">
              <Logo /> HealthConnect
            </span>
            <p className="footer-cta">Care that meets you where you are — private, secure and on your schedule.</p>
          </div>
          <p style={{ fontSize: 13, maxWidth: 420 }}>
            Not for emergencies. If you need urgent help, call your local emergency number. © 2026 HealthConnect Solutions.
          </p>
        </div>
      </footer>
    </>
  );
}
