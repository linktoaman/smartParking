import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import DecisionDialog from './components/DecisionDialog.jsx';
import ResponsiveTable from './components/ResponsiveTable.jsx';
import StatusTag from './components/StatusTag.jsx';

const EMPLOYEE_SESSION = {
  employee_id: 'demo-employee',
  csrf_token: 'fixture-csrf',
  capabilities: { employee: true, facilities: false },
};

let root;
let container;
let previousFetch;

function response(status, data) {
  return { ok: status >= 200 && status < 300, status, json: async () => data };
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  previousFetch = globalThis.fetch;
  globalThis.fetch = jest.fn();
  window.history.replaceState(null, '', '/');
  window.localStorage.clear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  globalThis.fetch = previousFetch;
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

function traverse(action) {
  return act(async () => {
    await new Promise((resolve) => {
      window.addEventListener('hashchange', resolve, { once: true });
      action();
    });
  });
}

/** Run bf57eed4a4434704bfeca877e146ef76, TASK-003, AC-003: checks guarded navigation and theme focus. */
test('focuses permitted headings through Back and Forward without exposing Facilities', async () => {
  window.history.replaceState(null, '', '/#inventory');
  const inventory = jest.fn(() => <p>Private Facilities panel</p>);
  globalThis.fetch.mockImplementation(async (path) => (
    path === '/v1/session' ? response(200, EMPLOYEE_SESSION) : response(200, [])
  ));
  await act(async () => root.render(<App slots={{ inventory }} />));

  const reserve = container.querySelector('a[href="#reserve"]');
  const bookings = container.querySelector('a[href="#bookings"]');
  const theme = container.querySelector('button[aria-pressed]');
  expect(container.querySelector('nav a[href="#inventory"]')).toBeNull();
  expect(reserve.getAttribute('aria-current')).toBe('page');
  expect(window.location.hash).toBe('#reserve');
  expect(document.activeElement).toBe(container.querySelector('h1'));

  theme.focus();
  act(() => theme.click());
  expect(theme.getAttribute('aria-pressed')).toBe('true');
  expect(container.querySelector('.shell').dataset.theme).toBe('dark');
  expect(document.activeElement).toBe(theme);

  bookings.focus();
  await traverse(() => bookings.click());
  expect(bookings.getAttribute('aria-current')).toBe('page');
  expect(document.activeElement.textContent).toBe('My bookings');
  await traverse(() => window.history.back());
  expect(window.location.hash).toBe('#reserve');
  expect(document.activeElement.textContent).toBe('Reserve a space');
  await traverse(() => window.history.forward());
  expect(document.activeElement.textContent).toBe('My bookings');

  act(() => container.querySelector('.skip-link').click());
  expect(document.activeElement).toBe(container.querySelector('main'));
  expect(window.location.hash).toBe('#bookings');
  expect(inventory).not.toHaveBeenCalled();
});

/** Run bf57eed4a4434704bfeca877e146ef76, TASK-003, AC-003: checks expiry removes private controls. */
test('removes private content and focuses sign-in when verification expires', async () => {
  window.history.replaceState(null, '', '/#inventory');
  globalThis.fetch.mockImplementation(async (path) => (
    path === '/v1/session' ? response(200, {
      ...EMPLOYEE_SESSION,
      capabilities: { employee: false, facilities: true },
    }) : response(200, [{ id: 'office', name: 'Seattle', time_zone: 'America/Los_Angeles' }])
  ));

  function Inventory() {
    return <p>Private inventory</p>;
  }

  await act(async () => root.render(<App slots={{ inventory: Inventory }} />));
  expect(container.querySelector('a[href="#inventory"]').getAttribute('aria-current')).toBe('page');
  expect(container.querySelector('a[href="#reserve"]')).toBeNull();
  expect(container.querySelector('footer').textContent).toContain('Seattle office time');
  expect(container.textContent).toContain('Private inventory');

  globalThis.fetch.mockResolvedValue(response(401));
  await act(async () => window.dispatchEvent(new Event('focus')));
  expect(container.textContent).not.toContain('Private inventory');
  expect(container.querySelector('nav, select, input[type="password"]')).toBeNull();
  expect(container.querySelector('[role="status"]').textContent).toContain('session has ended');
  expect(window.location.hash).toBe('#sign-in');
  expect(document.activeElement.textContent).toBe('Sign in');
});

/** Run bf57eed4a4434704bfeca877e146ef76, TASK-003, AC-003: checks auth controls revoke private access. */
test('labels demo fields and clears workspace after verified sign-out', async () => {
  window.history.replaceState(null, '', '/#inventory');
  globalThis.fetch
    .mockResolvedValueOnce(response(401))
    .mockResolvedValueOnce(response(200, EMPLOYEE_SESSION))
    .mockResolvedValueOnce(response(200, EMPLOYEE_SESSION))
    .mockResolvedValueOnce(response(200, []))
    .mockResolvedValueOnce(response(204));
  await act(async () => root.render(<App demoMode />));
  expect(window.location.hash).toBe('#sign-in');
  const form = container.querySelector('form');
  const username = form.elements.namedItem('username');
  const password = form.elements.namedItem('password');
  expect(username.labels[0].textContent).toContain('Demo username');
  expect(password.labels[0].textContent).toContain('Demo password');
  username.value = 'employee';
  password.value = 'fixture-password';
  await act(async () => form.requestSubmit());
  expect(globalThis.fetch).toHaveBeenCalledWith('/v1/session/demo', expect.objectContaining({
    method: 'POST',
    credentials: 'same-origin',
  }));
  expect(window.location.hash).toBe('#reserve');
  expect(document.activeElement.textContent).toBe('Reserve a space');

  const signOut = Array.from(container.querySelectorAll('button'))
    .find((button) => button.textContent === 'Sign out');
  await act(async () => signOut.click());
  expect(globalThis.fetch).toHaveBeenCalledWith('/v1/session', expect.objectContaining({
    method: 'DELETE',
    headers: expect.objectContaining({ 'X-CSRF-Token': 'fixture-csrf' }),
  }));
  expect(container.querySelector('nav')).toBeNull();
  expect(container.querySelector('input[type="password"]').value).toBe('');
});

/** Run bf57eed4a4434704bfeca877e146ef76, TASK-003, AC-003: checks sign-out recovery stays private. */
test('retries revocation with a fresh token without reopening private content', async () => {
  const reserve = jest.fn(() => <p>Private reservations</p>);
  const refreshed = { ...EMPLOYEE_SESSION, csrf_token: 'refreshed-csrf' };
  globalThis.fetch
    .mockResolvedValueOnce(response(200, EMPLOYEE_SESSION))
    .mockResolvedValueOnce(response(200, []))
    .mockResolvedValueOnce(response(403))
    .mockRejectedValueOnce(new Error('Connection lost'))
    .mockResolvedValueOnce(response(200, refreshed))
    .mockResolvedValueOnce(response(204));
  await act(async () => root.render(<App demoMode slots={{ reserve }} />));

  const findButton = (label) => Array.from(container.querySelectorAll('button'))
    .find(({ textContent }) => textContent === label);
  const initialRenders = reserve.mock.calls.length;
  expect(initialRenders).toBeGreaterThan(0);
  await act(async () => findButton('Sign out').click());
  expect(globalThis.fetch).toHaveBeenLastCalledWith('/v1/session', expect.objectContaining({
    method: 'GET',
  }));
  expect(container.querySelector('nav, form')).toBeNull();
  expect(container.textContent).not.toContain('Private reservations');

  await act(async () => findButton('Retry sign-out').click());
  expect(globalThis.fetch).toHaveBeenLastCalledWith('/v1/session', expect.objectContaining({
    method: 'DELETE',
    headers: expect.objectContaining({ 'X-CSRF-Token': 'refreshed-csrf' }),
  }));
  expect(reserve).toHaveBeenCalledTimes(initialRenders);
  expect(container.querySelector('form')).not.toBeNull();
});

function DecisionExample() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Review change</button>
      <DecisionDialog
        open={open}
        title="Confirm change"
        confirmLabel="Confirm"
        onConfirm={() => setOpen(false)}
        onGoBack={() => setOpen(false)}
      >
        <div style={{ display: 'none' }}>
          <button type="button" aria-label="Hidden action" />
        </div>
        <p>This changes the booking.</p>
      </DecisionDialog>
      <ResponsiveTable label="Bookings">
        <tbody><tr><td><StatusTag tone="positive">Confirmed</StatusTag></td></tr></tbody>
      </ResponsiveTable>
    </>
  );
}

/** Run bf57eed4a4434704bfeca877e146ef76, TASK-003, AC-003: checks modal containment and focus return. */
test('wraps dialog focus, handles Escape cancellation and exposes a focusable table', () => {
  act(() => root.render(<DecisionExample />));
  const dialog = container.querySelector('dialog');
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; };
  const trigger = container.querySelector('button');
  const [back, confirm] = dialog.querySelectorAll('.dialog-actions button');
  const tableRegion = container.querySelector('[role="region"]');
  tableRegion.focus();
  expect(document.activeElement).toBe(tableRegion);
  expect(tableRegion.getAttribute('aria-label')).toBe('Bookings');
  expect(tableRegion.textContent).toBe('Confirmed');

  trigger.focus();
  act(() => trigger.click());
  expect(dialog.open).toBe(true);
  const title = document.getElementById(dialog.getAttribute('aria-labelledby'));
  const description = document.getElementById(dialog.getAttribute('aria-describedby'));
  expect(title.textContent).toBe('Confirm change');
  expect(description.textContent).toBe('This changes the booking.');
  expect(document.activeElement).toBe(back);
  back.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Tab', shiftKey: true, bubbles: true, cancelable: true,
  }));
  expect(document.activeElement).toBe(confirm);
  confirm.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
  expect(document.activeElement).toBe(back);
  act(() => dialog.dispatchEvent(new Event('cancel', { cancelable: true })));
  expect(dialog.open).toBe(false);
  expect(document.activeElement).toBe(trigger);
});
