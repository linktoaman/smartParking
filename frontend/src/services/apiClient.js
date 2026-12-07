const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export class ApiError extends Error {
  constructor(status) {
    super(`Request failed (${status}).`);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function isLocalPath(path) {
  return typeof path === 'string' && /^\/(?!\/)[^\\\s]*$/.test(path);
}

export async function apiClient(path, {
  method = 'GET', body, csrfToken, signal, onUnauthorized,
} = {}) {
  if (!isLocalPath(path)) {
    throw new TypeError('API requests must use a same-origin path.');
  }

  const headers = { Accept: 'application/json' };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (csrfToken && !SAFE_METHODS.has(method.toUpperCase())) {
    headers['X-CSRF-Token'] = csrfToken;
  }

  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
  });

  if (!response.ok) {
    if (response.status === 401 && !signal?.aborted) {
      onUnauthorized?.();
    }
    throw new ApiError(response.status);
  }

  return response.status === 204 ? null : response.json();
}

export async function getSession(signal) {
  try {
    const session = await apiClient('/v1/session', { signal });
    if (typeof session?.employee_id === 'string' && session.employee_id
      && typeof session.csrf_token === 'string' && session.csrf_token
      && typeof session.capabilities?.employee === 'boolean'
      && typeof session.capabilities.facilities === 'boolean') {
      return session;
    }
    throw new TypeError('Unexpected session response.');
  } catch (error) {
    if (error instanceof ApiError && [401, 403].includes(error.status)) {
      return null;
    }
    throw error;
  }
}
