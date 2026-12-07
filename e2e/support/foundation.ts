import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type APIRequestContext, type APIResponse, type Page } from '@playwright/test';

const seed = JSON.parse(readFileSync(join(__dirname, '../fixtures/feat-000-foundation.seed.json'), 'utf8'));
type Actor = { id: string; username: string; employee_id: string; capabilities: { employee: boolean; facilities: boolean }; session?: string };
type Office = { id: string; name: string; time_zone: string };
type Environment = { id: string; app_env?: string; deployment_env?: string; eligible_after_sign_in?: boolean; actor_id?: string };
type Viewport = { id: string; width: number; height: number; color_scheme: 'light' };
type Criterion = 'FAC-001' | 'FAC-002' | 'FAC-003';

function record<Record extends { id: string }>(collection: Record[], id: string): Record {
  const match = collection.find((entry) => entry.id === id);
  if (!match) throw new Error(`Missing seed record: ${id}`);
  return match;
}

export function scenarioSeed(fac: Criterion) {
  const mapping = seed.scenarios[fac];
  const actors = mapping.actor_ids.map((id: string) => record<Actor>(seed.records.actors, id)) as Actor[];
  const environments = mapping.environment_ids.map((id: string) => record<Environment>(seed.records.environments, id)) as Environment[];
  const offices = (mapping.office_ids ?? []).map((id: string) => record<Office>(seed.records.offices, id)) as Office[];
  const viewports = (mapping.viewport_ids ?? []).map((id: string) => record<Viewport>(seed.records.viewports, id)) as Viewport[];
  return { actor: (id: string) => record(actors, id), environment: (id: string) => record(environments, id), offices, viewports,
    selectedOffice: () => record(offices, mapping.selected_office_id) };
}

export function credentials(actor: Actor) {
  const password = process.env[actor.capabilities.facilities ? 'PARKING_E2E_FACILITIES_PASSWORD' : 'PARKING_E2E_EMPLOYEE_PASSWORD'];
  if (!password) throw new Error(`Missing runtime password for ${actor.id}`);
  return { username: actor.username, password };
}

export const workspaceNav = (page: Page) => page.getByRole('navigation', { name: 'Parking workspace' });
export const heading = (page: Page, name: string) => page.getByRole('heading', { name, level: 1, exact: true });
export const sessionCookie = '__Host-parking_session';

export async function signIn(page: Page, actor: Actor) {
  const data = credentials(actor);
  await page.getByLabel('Demo username', { exact: true }).fill(data.username);
  await page.getByLabel('Demo password', { exact: true }).fill(data.password);
  await page.getByRole('button', { name: 'Sign in to demo', exact: true }).click();
}

export async function browserSession(page: Page) {
  await expect(workspaceNav(page)).toBeVisible();
  const stored = (await page.context().cookies(page.url())).find(({ name }) => name === sessionCookie);
  expect(stored, 'The browser holds a server-issued session').toBeDefined();
  return `${sessionCookie}=${stored!.value}`;
}

export function protectedApis(request: APIRequestContext, origin: string, cookie?: string) {
  return Promise.all(['/v1/session', '/v1/offices'].map((path) =>
    request.get(`${origin}${path}`, { headers: cookie ? { Cookie: cookie } : {} })));
}

export async function expectIdentity(response: APIResponse, actor: Actor) {
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ employee_id: actor.employee_id, capabilities: actor.capabilities });
}

export async function expectDenied(responses: APIResponse[], status: 401 | 403) {
  for (const response of responses) {
    expect(response.status()).toBe(status);
    const payload = await response.json();
    expect(Array.isArray(payload)).toBe(false);
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toMatch(/"(?:employee_id|capabilities|csrf_token|offices|time_zone)"/);
    for (const entry of [...seed.records.offices, ...seed.records.actors]) {
      expect(serialized).not.toContain(entry.id);
      if (entry.name) expect(serialized).not.toContain(entry.name);
    }
  }
}
