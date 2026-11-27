import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ButtonLink, ErrorState, Skeleton, useToast } from '../components.jsx';
import {
  REMINDER_LEAD_MS,
  buildAppointmentDeck,
  buildReminderNotificationPayload,
  computeReminderSchedule,
  getRelativeStackOrder,
  stepDeckIndex,
  triggerDeckHaptic,
} from '../patientDashboardData.ts';

const AUTO_CYCLE_MS = 4500;
const PEEL_DURATION_MS = 480;
const DRAG_THRESHOLD_PX = 34;
const REMINDER_STORAGE_KEY = 'hc_join_reminders_v1';

function readStoredReminders() {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(REMINDER_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function getNotificationPermission() {
  if (typeof window === 'undefined' || typeof window.Notification === 'undefined') {
    return 'unsupported';
  }
  return window.Notification.permission;
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e) => setReduced(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  return reduced;
}

export default function NextAppointmentDeck({ state, upcoming }) {
  const deck = useMemo(() => buildAppointmentDeck(upcoming), [upcoming]);
  const reducedMotion = usePrefersReducedMotion();
  const toast = useToast();

  const [activeIndex, setActiveIndex] = useState(0);
  const [peelingState, setPeelingState] = useState(null); // { id, direction: 'next' | 'prev' }
  const [hoverPaused, setHoverPaused] = useState(false);
  const [manualPaused, setManualPaused] = useState(false);
  const [cycleSeed, setCycleSeed] = useState(0);
  const [failedImages, setFailedImages] = useState({});
  const [dragOffsetY, setDragOffsetY] = useState(0);

  const [reminders, setReminders] = useState(readStoredReminders);
  const [firedReminders, setFiredReminders] = useState({});
  const [notifPermission, setNotifPermission] = useState(getNotificationPermission);

  const peelTimerRef = useRef(null);
  const reminderTimersRef = useRef({});
  const dragRef = useRef({ active: false, pointerId: null, startY: 0, deltaY: 0 });

  const total = deck.length;
  const safeActiveIndex = total > 0 ? activeIndex % total : 0;
  const isPaused = hoverPaused || manualPaused || reducedMotion;

  // Preload all 5 portraits so transitions never flash or shift layout
  useEffect(() => {
    if (typeof window === 'undefined') return;
    deck.forEach((item) => {
      if (!item.avatarUrl) return;
      const img = new window.Image();
      img.referrerPolicy = 'no-referrer';
      img.src = item.avatarUrl;
    });
  }, [deck]);

  // Persist enabled join reminders across refreshes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify(reminders));
    } catch {
      // Ignore storage quota errors in restricted frames
    }
  }, [reminders]);

  useEffect(() => {
    return () => {
      if (peelTimerRef.current) window.clearTimeout(peelTimerRef.current);
      Object.values(reminderTimersRef.current).forEach((timerId) => window.clearTimeout(timerId));
      reminderTimersRef.current = {};
    };
  }, []);

  const deliverBrowserNotification = useCallback(
    (card) => {
      const payload = buildReminderNotificationPayload(card);
      let nativeSent = false;
      if (typeof window !== 'undefined' && typeof window.Notification !== 'undefined') {
        if (window.Notification.permission === 'granted') {
          try {
            new window.Notification(payload.title, {
              body: payload.body,
              tag: payload.tag,
            });
            nativeSent = true;
          } catch {
            // Some sandboxed browsers require ServiceWorkerRegistration; toast fallback handles it
          }
        }
      }
      setFiredReminders((prev) => (prev[card.id] ? prev : { ...prev, [card.id]: true }));
      toast(
        nativeSent
          ? `${payload.title} — browser reminder sent.`
          : `${payload.title} · ${card.roomId}`,
      );
    },
    [toast],
  );

  // Maintain 5-minute pre-appointment notification timers for all enabled reminders
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    Object.values(reminderTimersRef.current).forEach((timerId) => window.clearTimeout(timerId));
    reminderTimersRef.current = {};

    const scheduleCard = (card) => {
      const sched = computeReminderSchedule(card.startTimeIso, Date.now(), REMINDER_LEAD_MS);
      if (sched.status === 'scheduled' && sched.delayMs != null) {
        reminderTimersRef.current[card.id] = window.setTimeout(() => {
          const check = computeReminderSchedule(card.startTimeIso, Date.now(), REMINDER_LEAD_MS);
          if (check.status === 'scheduled' && check.delayMs != null && check.delayMs > 0) {
            scheduleCard(card);
            return;
          }
          deliverBrowserNotification(card);
        }, sched.delayMs);
      }
    };

    deck.forEach((card) => {
      if (reminders[card.id] && !firedReminders[card.id]) {
        scheduleCard(card);
      }
    });

    return () => {
      Object.values(reminderTimersRef.current).forEach((timerId) => window.clearTimeout(timerId));
      reminderTimersRef.current = {};
    };
  }, [deck, reminders, firedReminders, deliverBrowserNotification]);

  const handleToggleReminder = useCallback(
    async (card) => {
      const currentlyEnabled = Boolean(reminders[card.id]);
      if (currentlyEnabled) {
        triggerDeckHaptic('toggleOff', { reducedMotion });
        setReminders((prev) => {
          const next = { ...prev };
          delete next[card.id];
          return next;
        });
        setFiredReminders((prev) => {
          if (!prev[card.id]) return prev;
          const next = { ...prev };
          delete next[card.id];
          return next;
        });
        toast(`Join reminder turned off for ${card.doctorName}.`);
        return;
      }

      triggerDeckHaptic('toggleOn', { reducedMotion });
      let perm = getNotificationPermission();
      if (perm === 'default' && typeof window !== 'undefined' && typeof window.Notification?.requestPermission === 'function') {
        try {
          perm = await window.Notification.requestPermission();
        } catch {
          perm = getNotificationPermission();
        }
      }
      setNotifPermission(perm);

      setReminders((prev) => ({ ...prev, [card.id]: true }));
      const sched = computeReminderSchedule(card.startTimeIso, Date.now(), REMINDER_LEAD_MS);
      if (sched.status === 'imminent') {
        deliverBrowserNotification(card);
        return;
      }

      if (perm === 'granted') {
        toast(`Join reminder enabled — browser notification scheduled 5 min before ${card.doctorName}.`);
      } else if (perm === 'denied') {
        toast(`Reminder saved for ${card.doctorName} (browser notifications blocked; in-app alert active).`);
      } else {
        toast(`Join reminder enabled — alert scheduled 5 min before ${card.doctorName}.`);
      }
    },
    [deliverBrowserNotification, reducedMotion, reminders, toast],
  );

  const triggerTransition = useCallback(
    (targetIndex, direction = 'next', { userInitiated = false } = {}) => {
      if (total <= 1) return;
      const normalizedTarget = ((targetIndex % total) + total) % total;
      if (normalizedTarget === safeActiveIndex) return;

      if (userInitiated) {
        triggerDeckHaptic(direction === 'prev' ? 'switchPrev' : 'switchNext', { reducedMotion });
      }

      const outgoing = deck[safeActiveIndex];
      if (!reducedMotion && outgoing) {
        if (peelTimerRef.current) window.clearTimeout(peelTimerRef.current);
        setPeelingState({ id: outgoing.id, direction });
        peelTimerRef.current = window.setTimeout(() => {
          setPeelingState(null);
          peelTimerRef.current = null;
        }, PEEL_DURATION_MS);
      }

      setActiveIndex(normalizedTarget);
      setCycleSeed((s) => s + 1);
    },
    [deck, reducedMotion, safeActiveIndex, total],
  );

  const goNextAuto = useCallback(() => {
    triggerTransition(stepDeckIndex(safeActiveIndex, 1, total), 'next', { userInitiated: false });
  }, [safeActiveIndex, total, triggerTransition]);

  const goNext = useCallback(() => {
    triggerTransition(stepDeckIndex(safeActiveIndex, 1, total), 'next', { userInitiated: true });
  }, [safeActiveIndex, total, triggerTransition]);

  const goPrev = useCallback(() => {
    triggerTransition(stepDeckIndex(safeActiveIndex, -1, total), 'prev', { userInitiated: true });
  }, [safeActiveIndex, total, triggerTransition]);

  const jumpTo = useCallback(
    (idx) => {
      if (idx === safeActiveIndex) {
        setCycleSeed((s) => s + 1);
        return;
      }
      const forwardSteps = getRelativeStackOrder(idx, safeActiveIndex, total);
      const direction = forwardSteps <= Math.floor(total / 2) ? 'next' : 'prev';
      triggerTransition(idx, direction, { userInitiated: true });
    },
    [safeActiveIndex, total, triggerTransition],
  );

  // Auto-cycle every 4.5s; resets after any manual navigation and freezes when paused
  useEffect(() => {
    if (isPaused || total <= 1) return undefined;
    const timer = window.setTimeout(() => {
      goNextAuto();
    }, AUTO_CYCLE_MS);
    return () => window.clearTimeout(timer);
  }, [isPaused, total, safeActiveIndex, cycleSeed, goNextAuto]);

  // Tactile vertical drag / flick support on the active card
  const handlePointerDown = (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('a, button, input, select, textarea')) return;
    dragRef.current = { active: true, pointerId: e.pointerId, startY: e.clientY, deltaY: 0 };
    setHoverPaused(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) return;
    const rawDelta = e.clientY - dragRef.current.startY;
    dragRef.current.deltaY = rawDelta;
    const clamped = Math.max(-28, Math.min(28, rawDelta * 0.45));
    setDragOffsetY(clamped);
  };

  const finishDrag = (e) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) return;
    const delta = dragRef.current.deltaY;
    dragRef.current = { active: false, pointerId: null, startY: 0, deltaY: 0 };
    setDragOffsetY(0);
    setHoverPaused(false);
    if (delta <= -DRAG_THRESHOLD_PX) {
      goNext();
    } else if (delta >= DRAG_THRESHOLD_PX) {
      goPrev();
    }
  };

  const markImageFailed = (id) => {
    setFailedImages((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  };

  if (state?.loading) {
    return (
      <div className="deck-shell">
        <div className="card deck-skeleton-card">
          <Skeleton lines={5} height={44} />
        </div>
      </div>
    );
  }

  if (state?.error) {
    return (
      <div className="deck-shell">
        <div className="card">
          <ErrorState error={state.error} onRetry={state.reload} />
        </div>
      </div>
    );
  }

  return (
    <div
      className="deck-shell"
      onMouseEnter={() => setHoverPaused(true)}
      onMouseLeave={() => setHoverPaused(false)}
      onFocus={() => setHoverPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setHoverPaused(false);
      }}
      aria-roledescription="carousel"
      aria-label="Next appointment 3D stacked deck rotating across 5 doctors"
      data-testid="next-appointment-deck"
    >
      <div className="deck-topbar">
        <div className="deck-heading-group">
          <p className="deck-kicker">Next appointment</p>
          <span className="deck-counter" aria-live="polite" data-testid="deck-counter">
            {String(safeActiveIndex + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
          </span>
        </div>

        <div className="deck-controls" role="group" aria-label="Appointment deck controls">
          <button
            type="button"
            className="deck-ctrl-btn"
            aria-label="Previous doctor appointment"
            onClick={goPrev}
            data-testid="deck-prev"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M10 3.5L5.5 8L10 12.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            className="deck-ctrl-btn"
            aria-label={manualPaused ? 'Resume auto-rotation' : 'Pause auto-rotation'}
            aria-pressed={manualPaused}
            onClick={() => setManualPaused((p) => !p)}
            data-testid="deck-pause"
          >
            {manualPaused ? (
              <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                <path d="M4.5 3.2L12.5 8L4.5 12.8V3.2Z" />
              </svg>
            ) : (
              <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                <rect x="3.5" y="3" width="3" height="10" rx="1" />
                <rect x="9.5" y="3" width="3" height="10" rx="1" />
              </svg>
            )}
          </button>
          <button
            type="button"
            className="deck-ctrl-btn"
            aria-label="Next doctor appointment"
            onClick={goNext}
            data-testid="deck-next"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M6 3.5L10.5 8L6 12.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>

      <div className={`deck-stage${reducedMotion ? ' is-reduced-motion' : ''}`}>
        {deck.map((card, idx) => {
          const stackPos = getRelativeStackOrder(idx, safeActiveIndex, total);
          const isFront = stackPos === 0;
          const isPeeling = peelingState?.id === card.id;
          const peelClass = isPeeling
            ? peelingState.direction === 'prev'
              ? ' is-peeling-prev'
              : ' is-peeling-next'
            : '';
          const depthClass = isPeeling
            ? 'deck-slot-peel'
            : stackPos === 0
              ? 'deck-slot-0'
              : stackPos === 1
                ? 'deck-slot-1'
                : stackPos === 2
                  ? 'deck-slot-2'
                  : 'deck-slot-back';

          const dragStyle =
            isFront && dragOffsetY !== 0 && !reducedMotion
              ? { transform: `translate3d(0, ${dragOffsetY}px, 0) scale(1)`, transition: 'none' }
              : undefined;

          const showPhoto = Boolean(card.avatarUrl && !failedImages[card.id]);
          const reminderOn = Boolean(reminders[card.id]);
          const reminderFired = Boolean(firedReminders[card.id]);
          const reminderCaption = reminderOn
            ? reminderFired
              ? 'Alert sent'
              : notifPermission === 'denied'
                ? 'In-app · 5 min prior'
                : 'Active · 5 min prior'
            : 'Alert 5 min before';

          return (
            <article
              key={card.id}
              className={`deck-card ${depthClass}${peelClass}${isFront ? ' is-active' : ''}`}
              style={dragStyle}
              aria-hidden={!isFront}
              data-stack-pos={isPeeling ? 'peeling' : stackPos}
              data-doctor={card.doctorName}
              onPointerDown={isFront ? handlePointerDown : undefined}
              onPointerMove={isFront ? handlePointerMove : undefined}
              onPointerUp={isFront ? finishDrag : undefined}
              onPointerCancel={isFront ? finishDrag : undefined}
            >
              {/* Ultra-thin 4.5s countdown progress bar on the active card top edge */}
              <div className="deck-progress-track" aria-hidden="true">
                {isFront && !reducedMotion && (
                  <span
                    key={`${card.id}-${cycleSeed}`}
                    className={`deck-progress-fill${isPaused ? ' is-paused' : ''}`}
                    style={{ animationDuration: `${AUTO_CYCLE_MS}ms` }}
                  />
                )}
              </div>

              <div className="deck-card-inner">
                {/* Status header */}
                <div className="deck-card-status-row">
                  <span
                    className={`deck-status-badge${card.status === 'Upcoming' ? ' is-upcoming' : ' is-confirmed'}${card.isOpenNow ? ' is-live' : ''}`}
                  >
                    <span className={`deck-status-dot${card.isOpenNow ? ' is-pulsing' : ''}`} aria-hidden="true" />
                    {card.status}
                  </span>
                  <span className="deck-room-pill">30 min · Encrypted</span>
                </div>

                {/* Doctor Identity Block with Upgraded Editorial Typography */}
                <div className="deck-identity">
                  <div className="deck-avatar-frame">
                    {showPhoto ? (
                      <img
                        src={card.avatarUrl}
                        alt={`Portrait of ${card.doctorName}`}
                        className="deck-avatar-img"
                        referrerPolicy="no-referrer"
                        onError={() => markImageFailed(card.id)}
                      />
                    ) : (
                      <span className="deck-avatar-fallback" aria-label={`Portrait of ${card.doctorName}`}>
                        {card.initials}
                      </span>
                    )}
                  </div>
                  <div className="deck-identity-copy">
                    <h2 className="deck-doctor-name">{card.doctorName}</h2>
                    <p className="deck-doctor-specialty">
                      <span>{card.specialty}</span>
                      <span className="deck-sep" aria-hidden="true">·</span>
                      <span>{card.consultationType}</span>
                    </p>
                  </div>
                </div>

                {/* Structured Appointment Metadata Grid */}
                <dl className="deck-meta-grid">
                  <div className="deck-meta-row">
                    <dt className="deck-meta-label">Date</dt>
                    <dd className="deck-meta-val deck-meta-strong">{card.dateLabel}</dd>
                  </div>
                  <div className="deck-meta-row">
                    <dt className="deck-meta-label">Time</dt>
                    <dd className="deck-meta-val deck-meta-time">
                      <span>{card.timeRange}</span>{' '}
                      <span className="deck-tz">({card.timeZoneLabel})</span>
                    </dd>
                  </div>
                  <div className="deck-meta-row">
                    <dt className="deck-meta-label">Reason</dt>
                    <dd className="deck-meta-val deck-meta-reason">{card.reason}</dd>
                  </div>
                  <div className="deck-meta-row">
                    <dt className="deck-meta-label">Room ID</dt>
                    <dd className="deck-meta-val">
                      <code className="deck-room-code">{card.roomId}</code>
                    </dd>
                  </div>
                  <div className="deck-meta-row">
                    <dt className="deck-meta-label">Room access</dt>
                    <dd className={`deck-meta-val deck-access${card.isOpenNow ? ' is-open' : ''}`}>
                      <span className={`deck-access-dot${card.isOpenNow ? ' is-pulsing' : ''}`} aria-hidden="true" />
                      <span>{card.roomAccess}</span>
                    </dd>
                  </div>
                </dl>

                {/* Visual Join Reminder Toggle (Browser notification 5 min before start) */}
                <div className={`deck-reminder-bar${reminderOn ? ' is-enabled' : ''}`}>
                  <div className="deck-reminder-copy">
                    <span className="deck-reminder-icon" aria-hidden="true">
                      <svg width="15" height="15" viewBox="0 0 20 20" fill="none">
                        <path
                          d="M10 3a4.5 4.5 0 0 0-4.5 4.5v2.6c0 .7-.26 1.37-.72 1.88L3.8 13.1c-.44.49-.1 1.27.56 1.27h11.28c.66 0 1-.78.56-1.27l-.98-1.12a2.8 2.8 0 0 1-.72-1.88V7.5A4.5 4.5 0 0 0 10 3Z"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          fill={reminderOn ? 'currentColor' : 'none'}
                          fillOpacity={reminderOn ? '0.16' : '0'}
                        />
                        <path
                          d="M8.2 15.8a2 2 0 0 0 3.6 0"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                        />
                      </svg>
                    </span>
                    <span className="deck-reminder-label">Join Reminder</span>
                    <span className="deck-reminder-sub" data-testid={`deck-reminder-status-${card.id}`}>
                      {reminderCaption}
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={reminderOn}
                    aria-label={`Join Reminder 5 minutes before appointment with ${card.doctorName}`}
                    className={`deck-switch${reminderOn ? ' is-on' : ''}`}
                    tabIndex={isFront ? 0 : -1}
                    disabled={!isFront}
                    onClick={() => handleToggleReminder(card)}
                    data-testid={`deck-reminder-toggle-${card.id}`}
                  >
                    <span className="deck-switch-thumb" aria-hidden="true" />
                  </button>
                </div>

                {/* Primary & Secondary Actions */}
                <div className="deck-actions">
                  <ButtonLink
                    to={card.joinTo}
                    variant={card.isOpenNow ? 'primary' : 'secondary'}
                    className={card.isOpenNow ? 'deck-btn-live' : 'deck-btn-join'}
                    tabIndex={isFront ? 0 : -1}
                  >
                    {card.isOpenNow ? 'Join consultation' : 'Enter waiting room'}
                  </ButtonLink>
                  <ButtonLink
                    to={card.detailsTo}
                    variant={card.isOpenNow ? 'secondary' : 'ghost'}
                    className="deck-btn-details"
                    tabIndex={isFront ? 0 : -1}
                  >
                    View details
                  </ButtonLink>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* 5-Doctor Mini-Avatar Direct Selector Strip */}
      <div className="deck-avatar-strip" role="tablist" aria-label="Select doctor appointment card">
        {deck.map((item, idx) => {
          const selected = idx === safeActiveIndex;
          const showThumb = Boolean(item.avatarUrl && !failedImages[item.id]);
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-label={`View ${item.doctorName}, ${item.specialty}`}
              className={`deck-thumb-btn${selected ? ' is-active' : ''}`}
              onClick={() => jumpTo(idx)}
              data-testid={`deck-avatar-${idx}`}
            >
              <span className="deck-thumb-circle">
                {showThumb ? (
                  <img
                    src={item.avatarUrl}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    onError={() => markImageFailed(item.id)}
                  />
                ) : (
                  <span className="deck-thumb-initials" aria-hidden="true">
                    {item.initials}
                  </span>
                )}
              </span>
              <span className="deck-thumb-name">{item.shortName}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
