const SESSION_KEY = 'hc.session';

// sessionStorage: the token dies with the tab and is never written to long-lived storage.
export const session = {
  get() {
    try {
      return JSON.parse(sessionStorage.getItem(SESSION_KEY));
    } catch {
      return null;
    }
  },
  set(value) {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(value));
  },
  clear() {
    sessionStorage.removeItem(SESSION_KEY);
  },
};

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const FRIENDLY = {
  0: 'Unable to reach HealthConnect. Check your connection and try again.',
  401: 'Your session has expired. Please sign in again.',
  403: "You don't have access to this record.",
  404: "We couldn't find that record.",
  429: 'Too many requests. Please wait a moment and try again.',
  500: 'Something went wrong on our side. Please try again.',
  503: 'This service is temporarily unavailable. Please try again shortly.',
};

/** Fetch wrapper: attaches the JWT, maps failures to safe, human messages (never raw server errors). */
export async function api(path, { method = 'GET', body, headers = {} } = {}) {
  const current = session.get();
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(current ? { Authorization: `Bearer ${current.token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, FRIENDLY[0]);
  }

  if (res.status === 401 && current) {
    session.clear();
    window.dispatchEvent(new Event('hc:expired'));
  }
  if (res.status === 204) return null;

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // 4xx and curated 503 messages are safe user-facing messages; raw 500 details are never shown.
    const message = (res.status < 500 || res.status === 503) && data?.message ? data.message : FRIENDLY[res.status] || FRIENDLY[500];
    throw new ApiError(res.status, message);
  }
  return data;
}
