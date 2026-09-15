import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api, session } from './api.js';
import { ButtonLink, EmptyState } from './components.jsx';

const AuthContext = createContext(null);

function tokenExpiry(token) {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload.exp * 1000;
  } catch {
    return 0;
  }
}

function initialUser() {
  const s = session.get();
  if (!s || tokenExpiry(s.token) <= Date.now()) {
    session.clear();
    return null;
  }
  return s.user;
}

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const [user, setUser] = useState(initialUser);

  useEffect(() => {
    const onExpired = () => {
      setUser(null);
      navigate('/login?expired=1', { replace: true });
    };
    window.addEventListener('hc:expired', onExpired);
    return () => window.removeEventListener('hc:expired', onExpired);
  }, [navigate]);

  // Sign out proactively when the token expires instead of failing on the next click.
  useEffect(() => {
    if (!user) return undefined;
    const ms = tokenExpiry(session.get()?.token) - Date.now();
    const timer = setTimeout(() => {
      session.clear();
      window.dispatchEvent(new Event('hc:expired'));
    }, Math.max(0, Math.min(ms, 2 ** 31 - 1)));
    return () => clearTimeout(timer);
  }, [user]);

  const start = useCallback((result) => {
    session.set({ token: result.token, user: result.user });
    setUser(result.user);
    return result.user;
  }, []);

  const login = useCallback(
    async (email, password) => start(await api('/api/auth/login', { method: 'POST', body: { email, password } })),
    [start],
  );

  const register = useCallback(
    async (name, email, password) => start(await api('/api/auth/register', { method: 'POST', body: { name, email, password } })),
    [start],
  );

  const logout = useCallback(() => {
    session.clear();
    setUser(null);
    navigate('/login', { replace: true });
  }, [navigate]);

  return <AuthContext.Provider value={{ user, login, register, logout }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

/** Route guard: unauthenticated users go to sign-in; wrong role sees a restriction without any record data. */
export function RequireAuth({ roles, children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) {
    return (
      <EmptyState title="Access restricted" action={<ButtonLink to="/">Go to your dashboard</ButtonLink>}>
        This area isn't available for your account.
      </EmptyState>
    );
  }
  return children;
}
