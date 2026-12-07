import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

jest.mock('react-dom/client', () => {
  const client = jest.requireActual('react-dom/client');
  return { ...client, createRoot: jest.fn(client.createRoot) };
});

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

/** Feature bf57eed4a4434704bfeca877e146ef76, TASK-001, AC-001: verifies the UI entry mounts. */
test('mounts the parking heading at the frontend entry point', () => {
  const container = document.createElement('div');
  container.id = 'root';
  document.body.append(container);

  try {
    act(() => {
      jest.requireActual('./main.jsx');
    });

    expect(createRoot).toHaveBeenCalledWith(container);
    expect(container.querySelector('main h1')?.textContent).toBe('Smart Parking Slot');
  } finally {
    act(() => {
      createRoot.mock.results[0]?.value.unmount();
    });
    createRoot.mockClear();
    container.remove();
  }
});
