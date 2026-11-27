import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { resolvePortrait } from './indiaConfig.js';

/* ---------- formatting ---------- */

export const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
export const JOIN_WINDOW_MINUTES = 30;

export const fmtDate = (d) => new Date(d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
export const fmtLongDate = (d) =>
  new Date(d).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
export const fmtTime = (d) => new Date(d).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export const fmtDateTime = (d) => `${fmtDate(d)} · ${fmtTime(d)}`;
export const minutesBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 60000);

export const isActive = (a) => ['PENDING', 'CONFIRMED', 'IN_PROGRESS'].includes(a.status) && new Date(a.endTime) > Date.now();
export const canJoin = (a) =>
  a.status === 'IN_PROGRESS' ||
  (a.status === 'CONFIRMED' &&
    Date.now() >= new Date(a.startTime).getTime() - JOIN_WINDOW_MINUTES * 60000 &&
    Date.now() <= new Date(a.endTime).getTime());
export const isToday = (d) => new Date(d).toDateString() === new Date().toDateString();

export function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export const firstName = (name = '') => name.replace(/^Dr\.\s*/, 'Dr. ').split(' ').slice(0, name.startsWith('Dr.') ? 2 : 1).join(' ');

/* ---------- data loading ---------- */

export function useLoad(loader, deps = []) {
  const [state, setState] = useState({ data: undefined, error: null, loading: true });
  const alive = useRef(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }));
    return loader().then(
      (data) => alive.current && setState({ data, error: null, loading: false }),
      (error) => alive.current && setState({ data: undefined, error, loading: false }),
    );
  }, deps);
  useEffect(() => {
    alive.current = true;
    reload();
    return () => {
      alive.current = false;
    };
  }, [reload]);
  const setData = useCallback((fn) => setState((s) => ({ ...s, data: typeof fn === 'function' ? fn(s.data) : fn })), []);
  return { ...state, reload, setData };
}

/* ---------- primitives ---------- */

export function Button({ variant = 'primary', size, loading = false, disabled, className = '', children, ...props }) {
  return (
    <button
      type="button"
      className={`btn btn-${variant}${size ? ` btn-${size}` : ''} ${className}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <span className="spinner" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function ButtonLink({ variant = 'primary', size, className = '', ...props }) {
  return <Link className={`btn btn-${variant}${size ? ` btn-${size}` : ''} ${className}`} {...props} />;
}

const LABELS = {
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  FAILED: 'Failed',
  RESCHEDULED: 'Rescheduled',
  DRAFT: 'Draft',
  FINALIZED: 'Finalized',
  UP: 'Operational',
  DOWN: 'Unavailable',
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
};

/** Status is always text + dot, never colour alone. */
export function StatusBadge({ status, rescheduled }) {
  const key = status === 'CONFIRMED' && rescheduled ? 'RESCHEDULED' : status;
  return <span className={`badge badge-${key.toLowerCase()}`}>{LABELS[key] ?? key}</span>;
}

export function Avatar({ id, name = '', size = 'md' }) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = resolvePortrait(id, name);
  const initials = name
    .replace(/^Dr\.\s*/, '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  if (src && !imgFailed) {
    return (
      <span className={`avatar avatar-${size} avatar-photo`}>
        <img
          src={src}
          alt={name ? `Portrait of ${name}` : 'Practitioner portrait'}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
        />
      </span>
    );
  }

  return (
    <span className={`avatar avatar-${size}`} aria-hidden="true">
      {initials}
    </span>
  );
}

export function Skeleton({ lines = 3, height = 76 }) {
  return (
    <div className="stack" role="status" aria-label="Loading">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton" style={{ height }} />
      ))}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <div className="alert alert-error" role="alert">
      <div className="stack" style={{ gap: 10 }}>
        <span>{error?.message || 'Something went wrong. Please try again.'}</span>
        {onRetry && (
          <div>
            <Button size="sm" variant="secondary" onClick={onRetry}>
              Try again
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="empty">
      <Orbit size={72} />
      <h3 className="h3">{title}</h3>
      {children && <p className="muted" style={{ maxWidth: 440 }}>{children}</p>}
      {action}
    </div>
  );
}

export function Alert({ type = 'info', children }) {
  return (
    <div className={`alert alert-${type}`} role={type === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

export function Field({ label, error, hint, children }) {
  const id = useId();
  const child = typeof children === 'function' ? children({ id, 'aria-invalid': !!error || undefined, 'aria-describedby': error || hint ? `${id}-d` : undefined }) : children;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {child}
      {(error || hint) && (
        <span id={`${id}-d`} className={error ? 'field-error' : 'hint'}>
          {error || hint}
        </span>
      )}
    </div>
  );
}

/* ---------- dialogs & toasts ---------- */

/** Native <dialog>: focus trapping, Esc to close and inert background come from the platform. */
export function Modal({ open, title, onClose, children, footer }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="modal" aria-labelledby={titleId} onClose={onClose} onCancel={onClose}>
      {open && (
        <>
          <div className="modal-body">
            <div className="row spread" style={{ flexWrap: 'nowrap', alignItems: 'start' }}>
              <h2 id={titleId} className="h3">
                {title}
              </h2>
              <button type="button" className="icon-btn" onClick={onClose} aria-label="Close dialog">
                ×
              </button>
            </div>
            {children}
          </div>
          {footer && <div className="modal-foot">{footer}</div>}
        </>
      )}
    </dialog>
  );
}

export function ConfirmDialog({ open, title, children, confirmLabel = 'Confirm', danger, loading, onConfirm, onCancel }) {
  return (
    <Modal
      open={open}
      title={title}
      onClose={onCancel}
      footer={
        <>
          <Button variant="ghost" onClick={onCancel} disabled={loading}>
            Keep as is
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="muted">{children}</div>
    </Modal>
  );
}

const ToastContext = createContext(() => {});

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((message, type = 'success') => {
    const id = crypto.randomUUID();
    setToasts((t) => [...t, { id, message, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}`} role={t.type === 'error' ? 'alert' : 'status'}>
            <span aria-hidden="true">{{ success: '✓', error: '!', warning: '!', info: 'i' }[t.type]}</span>
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

/* ---------- table with client-side paging ---------- */

export function DataTable({ columns, rows, empty = 'No records yet.', pageSize = 10, caption }) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = rows.slice(current * pageSize, (current + 1) * pageSize);
  return (
    <div className="stack">
      <div className="table-wrap">
        <table>
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="muted" style={{ textAlign: 'center', padding: 40 }}>
                  {empty}
                </td>
              </tr>
            ) : (
              visible.map((row) => (
                <tr key={row.id}>
                  {columns.map((c) => (
                    <td key={c.key}>{c.render ? c.render(row) : row[c.key]}</td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav className="row spread" aria-label="Pagination">
          <span className="hint">
            Page {current + 1} of {pages} · {rows.length} records
          </span>
          <div className="row">
            <Button size="sm" variant="secondary" disabled={current === 0} onClick={() => setPage(current - 1)}>
              Previous
            </Button>
            <Button size="sm" variant="secondary" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
              Next
            </Button>
          </div>
        </nav>
      )}
    </div>
  );
}

/* ---------- slot picker ---------- */

/** Available / selected / booked are distinguished by fill, strike-through and accessible labels. */
export function SlotPicker({ slots, bookedIds = [], selectedId, onSelect, keepId }) {
  const booked = useMemo(() => new Set(bookedIds), [bookedIds]);
  const days = useMemo(() => {
    const map = new Map();
    slots
      .filter((s) => new Date(s.startTime) > Date.now())
      .forEach((s) => {
        const key = new Date(s.startTime).toDateString();
        if (!map.has(key)) map.set(key, { date: s.startTime, slots: [] });
        map.get(key).slots.push(s);
      });
    return [...map.entries()];
  }, [slots]);
  const [day, setDay] = useState(null);

  if (days.length === 0) {
    return <EmptyState title="No open times">There's no upcoming availability right now. Please check back soon.</EmptyState>;
  }
  const active = days.find(([k]) => k === day) ?? days.find(([, v]) => v.slots.some((s) => !booked.has(s.id))) ?? days[0];

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="day-tabs" role="group" aria-label="Choose a day">
        {days.map(([key, v]) => {
          const open = v.slots.filter((s) => !booked.has(s.id)).length;
          const d = new Date(v.date);
          return (
            <button key={key} type="button" className="day-tab" aria-pressed={key === active[0]} onClick={() => setDay(key)}>
              <span className="day-tab-week">{d.toLocaleDateString(undefined, { weekday: 'short' })}</span>
              <span className="day-tab-num">{d.getDate()}</span>
              <span className="day-tab-open">{open ? `${open} open` : 'Full'}</span>
            </button>
          );
        })}
      </div>
      <div>
        <p className="label" style={{ marginBottom: 10 }}>
          {fmtLongDate(active[1].date)}
        </p>
        <div className="slot-grid" role="group" aria-label={`Available times on ${fmtLongDate(active[1].date)}`}>
          {active[1].slots.map((s) => {
            const taken = booked.has(s.id) && s.id !== keepId;
            const selected = s.id === selectedId;
            return (
              <button
                key={s.id}
                type="button"
                className="slot"
                disabled={taken}
                aria-pressed={selected}
                aria-label={`${fmtTime(s.startTime)}${taken ? ', already booked' : selected ? ', selected' : ', available'}`}
                onClick={() => onSelect(s)}
              >
                {selected && <span aria-hidden="true">✓ </span>}
                {fmtTime(s.startTime)}
              </button>
            );
          })}
        </div>
      </div>
      <div className="row legend" aria-hidden="true">
        <span><i className="swatch swatch-open" /> Available</span>
        <span><i className="swatch swatch-selected" /> Selected</span>
        <span><i className="swatch swatch-booked" /> Booked</span>
        <span className="hint">Times in your time zone ({TIME_ZONE})</span>
      </div>
    </div>
  );
}

/* ---------- illustration ---------- */

/** Globe-and-orbit motif borrowed from the reference hero, recoloured with a care cross. */
export function Orbit({ size = 320 }) {
  const gid = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 320 320" aria-hidden="true" className="orbit">
      <defs>
        <radialGradient id={`g${gid}`} cx="38%" cy="32%" r="75%">
          <stop offset="0%" stopColor="#7BE3A2" />
          <stop offset="55%" stopColor="#3F8A4E" />
          <stop offset="100%" stopColor="#2E4F21" />
        </radialGradient>
      </defs>
      <ellipse cx="160" cy="160" rx="150" ry="52" fill="none" stroke="#E7A68E" strokeWidth="5" transform="rotate(-28 160 160)" />
      <circle cx="160" cy="160" r="96" fill={`url(#g${gid})`} />
      <path d="M146 112h28v34h34v28h-34v34h-28v-34h-34v-28h34z" fill="#F9F9F9" opacity="0.92" />
      <ellipse cx="160" cy="160" rx="150" ry="52" fill="none" stroke="#E7A68E" strokeWidth="5" transform="rotate(38 160 160)" strokeDasharray="300 640" />
      <circle cx="47" cy="208" r="13" fill="#F4C3AE" />
      <circle cx="258" cy="80" r="10" fill="#F4C3AE" />
      <circle cx="232" cy="262" r="8" fill="#F4C3AE" />
    </svg>
  );
}

/**
 * Redesigned HealthConnect geometric mark:
 * - Cut extra details: 4 minimal rounded rects, zero gradients or fine lines.
 * - Negative space: centered medical cross (+) carved between the quadrants.
 * - Pattern-breaking: upper-right mint node is offset and tilted 12 deg.
 * - Color contrast: 2-tone palette (#1F4722 + #6CE29B), inverted light mode, and B&W mono mode.
 */
export function Logo({ size = 28, variant = 'default' }) {
  const palette =
    variant === 'light'
      ? { primary: '#FFFFFF', accent: '#8CF0B2' }
      : variant === 'mono'
        ? { primary: '#111111', accent: '#111111' }
        : { primary: '#1F4722', accent: '#6CE29B' };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="brand-mark"
    >
      <rect x="3" y="4" width="10.5" height="10.5" rx="3" fill={palette.primary} />
      <rect x="3" y="18.5" width="10.5" height="10.5" rx="3" fill={palette.primary} />
      <rect x="17.5" y="18.5" width="10.5" height="10.5" rx="3" fill={palette.primary} />
      <rect
        x="19"
        y="3"
        width="10"
        height="10"
        rx="3"
        fill={palette.accent}
        transform="rotate(12 24 8)"
      />
    </svg>
  );
}

/**
 * Standardized HealthConnect wordmark:
 * Pairs the negative-space mark with tightened Plus Jakarta Sans kerning and a
 * customized geometric "C" letterform whose angled upper terminal echoes the mark's 12 deg tilt.
 */
export function BrandWordmark({ size = 28, variant = 'default', suffix = '' }) {
  const accentColor = variant === 'light' ? '#8CF0B2' : variant === 'mono' ? '#111111' : '#3C8C57';
  return (
    <span className={`brand-lockup brand-lockup-${variant}`}>
      <Logo size={size} variant={variant} />
      <span className="brand-word">
        <span className="brand-health">Health</span>
        <span className="brand-connect">
          <svg
            className="brand-c-glyph"
            viewBox="0 0 14 16"
            width="0.68em"
            height="0.78em"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M11.6 4.5A5.5 5.5 0 1 0 11.6 11.5"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <rect
              x="9.7"
              y="2.6"
              width="3.1"
              height="3.1"
              rx="0.85"
              fill={accentColor}
              transform="rotate(12 11.25 4.15)"
            />
          </svg>
          <span className="sr-only">C</span>onnect
        </span>
        {suffix && <span className="brand-suffix">{suffix}</span>}
      </span>
    </span>
  );
}
