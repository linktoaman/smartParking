import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import Shell from './components/Shell.jsx';
import StatusTag from './components/StatusTag.jsx';
import { apiClient, getSession, isLocalPath } from './services/apiClient.js';

const ROUTES = [
  { id: 'reserve', label: 'Reserve', heading: 'Reserve a space', capability: 'employee' },
  { id: 'bookings', label: 'Bookings', heading: 'My bookings', capability: 'employee' },
  { id: 'history', label: 'History', heading: 'Booking history', capability: 'employee' },
  { id: 'inventory', label: 'Inventory', heading: 'Parking inventory', capability: 'facilities' },
  { id: 'closures', label: 'Closures', heading: 'Parking closures', capability: 'facilities' },
];

const THEME_KEY = 'office-parking-theme';
const SIGN_IN = { id: 'sign-in', heading: 'Sign in' };
const CHECKING = { pending: true, announcement: 'Checking your session…' };
const SESSION_ENDED = { announcement: 'Your session has ended. Please sign in again.' };
const SESSION_UNAVAILABLE = { announcement: 'Could not verify your session.', canRetry: true };

function subscribeToHash(notify) {
  window.addEventListener('hashchange', notify);
  return () => window.removeEventListener('hashchange', notify);
}

function readHash() {
  return window.location.hash.slice(1);
}

function initialTheme() {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch {
    return 'light';
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function SignIn({ demoMode, companySignInPath, onSignIn, pending }) {
  function submitCredentials(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    form.reset();
    onSignIn({ username: fields.get('username'), password: fields.get('password') });
  }

  if (demoMode) {
    return (
      <section className="surface sign-in-card" aria-label="Demo sign-in">
        <StatusTag tone="caution">Isolated demo</StatusTag>
        <p>Use a demo account. Do not enter your company credentials.</p>
        <form onSubmit={submitCredentials}>
          <div className="field-grid">
            <label htmlFor="demo-username">
              Demo username
              <input id="demo-username" name="username" autoComplete="username" maxLength={64} required />
            </label>
            <label htmlFor="demo-password">
              Demo password
              <input
                id="demo-password" name="password" type="password"
                autoComplete="current-password" maxLength={1024} required
              />
            </label>
          </div>
          <button className="primary" type="submit" disabled={pending}>Sign in to demo</button>
        </form>
      </section>
    );
  }

  return (
    <section className="surface sign-in-card" aria-label="Company sign-in">
      <p>Use your company account to access office parking.</p>
      {isLocalPath(companySignInPath) ? (
        <a className="primary" href={companySignInPath}>Continue to company sign-in</a>
      ) : <p>Company sign-in is not configured for this deployment.</p>}
    </section>
  );
}

function Workspace({
  session, routes, route, slots, onSessionEnded, shellProps,
}) {
  const [directory, setDirectory] = useState({ offices: [], message: 'Loading offices…' });
  const [officeId, setOfficeId] = useState('');
  const { csrf_token: csrfToken } = session;
  const request = useCallback((path, options) => apiClient(path, {
    ...options,
    csrfToken,
    onUnauthorized: () => onSessionEnded(csrfToken),
  }), [csrfToken, onSessionEnded]);

  useEffect(() => {
    const controller = new AbortController();
    request('/v1/offices', { signal: controller.signal }).then((offices) => {
      if (!controller.signal.aborted) {
        setDirectory({ offices, message: offices.length ? 'Offices loaded.' : 'No offices are available.' });
      }
    }).catch(() => {
      if (!controller.signal.aborted) {
        setDirectory({ offices: [], message: 'The office directory could not be loaded.' });
      }
    });
    return () => controller.abort();
  }, [request]);

  const { offices, message } = directory;
  const office = offices.find(({ id }) => id === officeId) ?? offices[0];
  const Slot = slots[route.id];

  return (
    <Shell {...shellProps} routes={routes} activeRoute={route.id} heading={route.heading} office={office}>
      <div className="workspace-grid">
        <aside className="surface workspace-context" aria-label="Office context">
          <p className="eyebrow">{route.capability === 'facilities' ? 'Facilities workspace' : 'Employee workspace'}</p>
          {offices.length > 0 && (
            <label htmlFor="workspace-office">
              Office
              <select
                id="workspace-office" value={office.id}
                onChange={(event) => setOfficeId(event.target.value)}
              >
                {offices.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
          )}
          <p role="status" className={offices.length ? 'visually-hidden' : undefined}>{message}</p>
        </aside>
        <section className="surface workspace-panel" aria-label={route.heading}>
          {Slot ? <Slot key={route.id} office={office} request={request} /> : <p>This workspace view is not yet available.</p>}
        </section>
      </div>
    </Shell>
  );
}

export default function App({ demoMode = false, companySignInPath, slots = {} }) {
  const hash = useSyncExternalStore(subscribeToHash, readHash);
  const [theme, setTheme] = useState(initialTheme);
  const [auth, setAuth] = useState(CHECKING);
  const [checkVersion, setCheckVersion] = useState(0);
  const {
    session, pending, announcement, canRetry, signingOut, signOutFailed,
  } = auth;
  const csrfToken = session?.csrf_token;
  const checking = auth === CHECKING;
  const routes = ROUTES.filter(({ capability }) => session?.capabilities[capability] === true);
  const route = routes.find(({ id }) => id === hash) ?? routes[0] ?? SIGN_IN;
  const routeId = route.id;

  useEffect(() => {
    if (!checking && hash !== routeId && readHash() === hash) {
      window.history.replaceState(window.history.state, '', `#${routeId}`);
      window.dispatchEvent(new Event('hashchange'));
    }
  }, [checking, hash, routeId]);

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      return;
    }
  }, [theme]);

  useEffect(() => {
    const controller = new AbortController();
    getSession(controller.signal).then((verified) => {
      if (!controller.signal.aborted) {
        setAuth({ session: verified });
      }
    }).catch(() => {
      if (!controller.signal.aborted) {
        setAuth(SESSION_UNAVAILABLE);
      }
    });
    return () => controller.abort();
  }, [checkVersion]);

  useEffect(() => {
    if (!csrfToken) {
      return undefined;
    }
    let controller;
    function refreshSession() {
      controller?.abort();
      const activeCheck = new AbortController();
      controller = activeCheck;
      function updateIfCurrent(next) {
        if (!activeCheck.signal.aborted) {
          setAuth((current) => (current.session?.csrf_token === csrfToken ? next(current) : current));
        }
      }
      getSession(activeCheck.signal).then((verified) => {
        updateIfCurrent((current) => (verified ? { ...current, session: verified } : SESSION_ENDED));
      }).catch(() => updateIfCurrent(() => SESSION_UNAVAILABLE));
    }

    function restorePage(event) {
      if (event.persisted) {
        refreshSession();
      }
    }

    const timer = window.setInterval(refreshSession, 60_000);
    window.addEventListener('focus', refreshSession);
    window.addEventListener('pageshow', restorePage);
    return () => {
      controller?.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshSession);
      window.removeEventListener('pageshow', restorePage);
    };
  }, [csrfToken]);

  const endSession = useCallback((token) => {
    setAuth((current) => (current.session?.csrf_token === token ? SESSION_ENDED : current));
  }, []);

  async function signIn(credentials) {
    setAuth({ pending: true, signingIn: true, announcement: 'Signing in…' });
    try {
      await apiClient('/v1/session/demo', { method: 'POST', body: credentials });
      const verified = await getSession();
      setAuth(verified ? { session: verified, announcement: 'Signed in.' } : SESSION_UNAVAILABLE);
    } catch {
      setAuth({ announcement: 'Demo sign-in failed. Check your credentials and try again.' });
    }
  }

  async function signOut() {
    setAuth({ pending: true, signingOut: true, announcement: 'Signing out…' });

    function revoke(token) {
      return apiClient('/v1/session', { method: 'DELETE', csrfToken: token });
    }

    async function revokeWithFreshToken() {
      const verified = await apiClient('/v1/session');
      const token = verified?.csrf_token;
      if (typeof token !== 'string' || !token) {
        throw new TypeError('Missing sign-out token.');
      }
      await revoke(token);
    }

    try {
      if (csrfToken) {
        await revoke(csrfToken).catch((error) => {
          if (error.status !== 403) {
            throw error;
          }
          return revokeWithFreshToken();
        });
      } else {
        await revokeWithFreshToken();
      }
      setAuth({ announcement: 'Signed out.' });
    } catch (error) {
      setAuth(error.status === 401 ? { announcement: 'Signed out.' } : {
        announcement: 'Could not confirm sign-out. Retry to end your session.',
        signOutFailed: true,
      });
    }
  }

  function retry() {
    setAuth(CHECKING);
    setCheckVersion((version) => version + 1);
  }

  const shellProps = {
    theme,
    onToggleTheme: () => setTheme((current) => (current === 'dark' ? 'light' : 'dark')),
    focusKey: hash,
    announcement,
  };
  let heading = SIGN_IN.heading;
  if (checking) {
    heading = 'Office Parking';
  } else if (signingOut || signOutFailed) {
    heading = 'Sign out';
  }

  return (
    <>
      <p className="visually-hidden" role="status">{announcement}</p>
      {route !== SIGN_IN ? (
        <Workspace
          key={session.employee_id}
          session={session}
          routes={routes}
          route={route}
          slots={slots}
          onSessionEnded={endSession}
          shellProps={{ ...shellProps, onSignOut: signOut }}
        />
      ) : (
        <Shell {...shellProps} heading={heading}>
          {canRetry && <button type="button" onClick={retry}>Retry session check</button>}
          {signOutFailed && <button type="button" onClick={signOut}>Retry sign-out</button>}
          {!session && !signOutFailed && (!pending || auth.signingIn) && (
            <SignIn
              demoMode={demoMode}
              companySignInPath={companySignInPath}
              onSignIn={signIn}
              pending={pending}
            />
          )}
          {session && (
            <>
              <p>No parking workspace is available for this account.</p>
              <button type="button" onClick={signOut}>Sign out</button>
            </>
          )}
        </Shell>
      )}
    </>
  );
}
