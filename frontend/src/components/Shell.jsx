import { useEffect, useRef, useState } from 'react';

function OfficeFooter({ office }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!office) {
      return undefined;
    }
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(timer);
  }, [office]);

  let officeTime;
  if (office?.time_zone) {
    try {
      officeTime = new Intl.DateTimeFormat('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: office.time_zone,
      }).format(now);
    } catch (error) {
      if (!(error instanceof RangeError)) {
        throw error;
      }
    }
  }

  return (
    <footer className="shell-footer">
      {officeTime ? (
        <p>
          {office.name} office time · <time dateTime={now.toISOString()}>{officeTime}</time>
          {' '}({office.time_zone})
        </p>
      ) : <p>Parking dates and times use the office’s local time.</p>}
    </footer>
  );
}

export default function Shell({
  theme, onToggleTheme, routes = [], activeRoute, heading, focusKey,
  onSignOut, office, announcement, children,
}) {
  const headingRef = useRef(null);
  const mainRef = useRef(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, [focusKey, heading]);

  function skipToContent(event) {
    event.preventDefault();
    mainRef.current?.focus();
  }

  return (
    <div className="shell" data-theme={theme}>
      <a className="skip-link" href="#main-content" onClick={skipToContent}>Skip to content</a>
      <header className="shell-header">
        <div className="header-inner">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">P</span>Office Parking
          </div>
          <div className="header-controls">
            <button type="button" onClick={onToggleTheme} aria-pressed={theme === 'dark'}>
              Dark theme
            </button>
            {onSignOut && <button type="button" onClick={onSignOut}>Sign out</button>}
          </div>
        </div>
      </header>
      <div className="shell-content">
        {routes.length > 0 && (
          <nav aria-label="Parking workspace">
            {routes.map(({ id, label }) => (
              <a key={id} href={`#${id}`} aria-current={activeRoute === id ? 'page' : undefined}>
                {label}
              </a>
            ))}
          </nav>
        )}
        <main id="main-content" ref={mainRef} tabIndex={-1} aria-labelledby="workspace-heading">
          <h1 id="workspace-heading" ref={headingRef} tabIndex={-1}>{heading}</h1>
          <p className="announcement" aria-hidden="true">{announcement}</p>
          {children}
        </main>
      </div>
      <OfficeFooter key={office?.id ?? 'no-office'} office={office} />
    </div>
  );
}
