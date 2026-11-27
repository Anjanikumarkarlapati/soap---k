import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { Avatar, BrandWordmark, Button, ButtonLink } from './components.jsx';
import { INDIA_CONTACT } from './indiaConfig.js';

const NAV = {
  PATIENT: [
    ['/', 'Home'],
    ['/find', 'Practitioners'],
    ['/appointments', 'Appointments'],
    ['/prescriptions', 'Prescriptions'],
    ['/profile', 'Profile'],
  ],
  PRACTITIONER: [
    ['/', 'Dashboard'],
    ['/appointments', 'Schedule'],
    ['/availability', 'Availability'],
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
          <Link to="/" className="brand" aria-label="HealthConnect home">
            <BrandWordmark size={28} />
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
                Book consultation
              </ButtonLink>
            )}
            <div className="user-chip">
              <Avatar id={user.id} name={user.name} size="sm" />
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
          <div className="stack" style={{ gap: 12, maxWidth: 460 }}>
            <span className="brand">
              <BrandWordmark size={30} variant="light" suffix="India" />
            </span>
            <p className="footer-cta">Care that meets you where you are — private, secure, and on your schedule.</p>
            <p style={{ fontSize: 13, color: 'var(--green-200)' }}>{INDIA_CONTACT.emergencyNotice}</p>
          </div>
          <div className="footer-contact">
            <div className="stack" style={{ gap: 6 }}>
              <span className="footer-heading">India Headquarters</span>
              <address style={{ fontStyle: 'normal', fontSize: 14, lineHeight: 1.55 }}>
                {INDIA_CONTACT.organization}
                <br />
                {INDIA_CONTACT.addressLine1}
                <br />
                {INDIA_CONTACT.addressLine2}
              </address>
            </div>
            <div className="stack" style={{ gap: 6 }}>
              <span className="footer-heading">24×7 Care Desk</span>
              <p style={{ fontSize: 14, lineHeight: 1.65 }}>
                <span className="mono nowrap">{INDIA_CONTACT.phone}</span>
                <br />
                Toll-Free <span className="mono nowrap">{INDIA_CONTACT.tollFree}</span>
                <br />
                {INDIA_CONTACT.email}
                <br />
                <span style={{ fontSize: 13, opacity: 0.85 }}>{INDIA_CONTACT.hours}</span>
              </p>
            </div>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© 2026 {INDIA_CONTACT.organization}</span>
          <span>{INDIA_CONTACT.regionLabel}</span>
        </div>
      </footer>
    </>
  );
}
