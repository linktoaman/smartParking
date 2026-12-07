import { expect, test, type APIResponse, type Response } from '@playwright/test';
import { databaseConfigured, databaseRequired, demoApi, demoWeb, eligibilityApi, productionApi, productionWeb, rejectedApi } from '../../support/deployments';
import { browserSession, credentials, expectDenied, expectIdentity, heading, protectedApis, scenarioSeed, sessionCookie, signIn, workspaceNav } from '../../support/foundation';
import { databaseProbe, runBackend } from '../../support/process-checks';

const tag = ['@FEAT-000', '@FAC-002'];
const seed = scenarioSeed('FAC-002');
const employee = seed.actor('demo-employee');
const facilities = seed.actor('demo-facilities');
const employeeLinks = ['Reserve', 'Bookings', 'History'];
const facilitiesLinks = ['Inventory', 'Closures'];

test('The demo employee can use only the employee workspace', { tag }, async ({ page, request }) => {
  const nav = workspaceNav(page);
  await test.step('Given a fresh signed-out browser in the isolated demo', async () => {
    await page.goto('/');
    await expect(heading(page, 'Sign in')).toBeVisible();
  });
  await test.step('When the demo employee signs in', async () => {
    await signIn(page, employee);
  });
  await test.step('Then the session API verifies the employee identity and grants employee access but not Facilities access', async () => {
    const cookie = await browserSession(page);
    await expectIdentity(await request.get(`${demoApi}/v1/session`, { headers: { Cookie: cookie } }), employee);
  });
  await test.step('And the navigation offers Reserve, Bookings, and History but not Inventory or Closures', async () => {
    for (const name of employeeLinks) await expect(nav.getByRole('link', { name, exact: true })).toBeVisible();
    for (const name of facilitiesLinks) await expect(nav.getByRole('link', { name, exact: true })).toHaveCount(0);
  });
  await test.step('When the employee opens the Inventory view directly', async () => {
    await page.goto('/#inventory');
  });
  await test.step('Then the browser shows Reserve a space instead of the Facilities workspace', async () => {
    await expect(heading(page, 'Reserve a space')).toBeVisible();
    await expect(page.getByText('Facilities workspace', { exact: true })).toHaveCount(0);
  });
});

test('The demo Facilities account can use both workspaces', { tag }, async ({ page, request }) => {
  const nav = workspaceNav(page);
  await test.step('Given a separate fresh signed-out browser in the isolated demo', async () => {
    await page.goto('/');
    await expect(heading(page, 'Sign in')).toBeVisible();
  });
  await test.step('When the demo Facilities user signs in', async () => {
    await signIn(page, facilities);
  });
  await test.step("Then the session API verifies the Facilities user's distinct identity and grants both employee and Facilities access", async () => {
    const cookie = await browserSession(page);
    const response = await request.get(`${demoApi}/v1/session`, { headers: { Cookie: cookie } });
    await expectIdentity(response, facilities);
    expect((await response.json()).employee_id).not.toBe(employee.employee_id);
  });
  await test.step('And the navigation offers Reserve, Bookings, History, Inventory, and Closures', async () => {
    for (const name of [...employeeLinks, ...facilitiesLinks]) await expect(nav.getByRole('link', { name, exact: true })).toBeVisible();
  });
  await test.step('When the Facilities user opens Inventory', async () => {
    await nav.getByRole('link', { name: 'Inventory', exact: true }).click();
  });
  await test.step('Then Parking inventory is shown in the Facilities workspace', async () => {
    await expect(heading(page, 'Parking inventory')).toBeVisible();
    await expect(page.getByText('Facilities workspace', { exact: true })).toBeVisible();
  });
  await test.step('When the Facilities user opens Bookings', async () => {
    await nav.getByRole('link', { name: 'Bookings', exact: true }).click();
  });
  await test.step('Then My bookings is shown in the employee workspace', async () => {
    await expect(heading(page, 'My bookings')).toBeVisible();
    await expect(page.getByText('Employee workspace', { exact: true })).toBeVisible();
  });
});

test('A signed-out visitor cannot access the workspace or its APIs', { tag }, async ({ page, request }) => {
  let responses: APIResponse[];
  await test.step('Given a fresh signed-out browser in the isolated demo', async () => {
    expect(seed.actor('signed-out-visitor').session).toBe('none');
    expect(await page.context().cookies()).toEqual([]);
  });
  await test.step('When the visitor opens the Reserve view directly', async () => {
    await page.goto('/#reserve');
  });
  await test.step('Then Office Parking shows Sign in without workspace navigation', async () => {
    await expect(page.getByRole('banner').getByText('Office Parking')).toBeVisible();
    await expect(heading(page, 'Sign in')).toBeVisible();
    await expect(workspaceNav(page)).toHaveCount(0);
  });
  await test.step('When the visitor directly requests the session and office directory APIs', async () => {
    responses = await protectedApis(request, demoApi);
  });
  await test.step('Then both APIs respond with 401 and reveal no session or office data', async () => {
    await expectDenied(responses, 401);
  });
});

test('Signing out invalidates the session on the server', { tag }, async ({ page, request }) => {
  let priorCookie: string;
  let signOutResponse: Response;
  let responses: APIResponse[];
  await test.step('Given the demo employee is signed in in a fresh isolated demo session', async () => {
    test.skip(!databaseConfigured, databaseRequired);
    await page.goto('/');
    await signIn(page, employee);
    priorCookie = await browserSession(page);
  });
  await test.step('And the session and office directory APIs accept that session', async () => {
    const [session, directory] = await protectedApis(request, demoApi, priorCookie);
    await expectIdentity(session, employee);
    expect(directory.status()).toBe(200);
  });
  await test.step('When the employee chooses Sign out', async () => {
    [signOutResponse] = await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname === '/v1/session' && response.request().method() === 'DELETE'),
      page.getByRole('button', { name: 'Sign out', exact: true }).click(),
    ]);
  });
  await test.step('Then the sign-out API responds with 204 and the browser returns to Sign in', async () => {
    expect(signOutResponse.status()).toBe(204);
    await expect(heading(page, 'Sign in')).toBeVisible();
  });
  await test.step('And reloading does not restore the workspace', async () => {
    await page.reload();
    await expect(heading(page, 'Sign in')).toBeVisible();
    await expect(workspaceNav(page)).toHaveCount(0);
  });
  await test.step('When the session and office directory APIs are each called without a session and again with the prior session', async () => {
    responses = [...await protectedApis(request, demoApi), ...await protectedApis(request, demoApi, priorCookie)];
  });
  await test.step('Then every request responds with 401 and reveals no session or office data', async () => {
    await expectDenied(responses, 401);
  });
});

test('An active session loses access when the employee becomes ineligible', { tag }, async ({ request }) => {
  const deployment = seed.environment('eligibility-demo');
  let sameCookie: string;
  let responses: APIResponse[];
  await test.step('Given the demo Facilities user is signed in in a separate eligibility test deployment', async () => {
    test.skip(!databaseConfigured, databaseRequired);
    const login = await request.post(`${eligibilityApi}/v1/session/demo`, { data: credentials(facilities) });
    await expectIdentity(login, facilities);
    const cookie = login.headersArray().find(({ name, value }) => name.toLowerCase() === 'set-cookie' && value.startsWith(`${sessionCookie}=`));
    expect(cookie, 'The eligibility deployment issued a session cookie').toBeDefined();
    sameCookie = cookie!.value.split(';')[0];
  });
  await test.step('And the session and office directory APIs accept that session', async () => {
    const [session, directory] = await protectedApis(request, eligibilityApi, sameCookie);
    await expectIdentity(session, facilities);
    expect(directory.status()).toBe(200);
  });
  await test.step('When the test identity authority marks that Facilities user ineligible without signing them out', async () => {
    expect(deployment.eligible_after_sign_in).toBe(false);
    expect(deployment.actor_id).toBe(facilities.employee_id);
    const change = await request.put(`${eligibilityApi}/_e2e/identity/${deployment.actor_id}/ineligible`);
    expect(change.status()).toBe(204);
  });
  await test.step('And the user directly requests the session and office directory APIs with the same session', async () => {
    responses = await protectedApis(request, eligibilityApi, sameCookie);
  });
  await test.step('Then both APIs respond with 403 and reveal no session or office data', async () => {
    await expectDenied(responses, 403);
  });
});

test('Production offers neither demo sign-in nor demo seeding', { tag }, async ({ page, browser, request }) => {
  const deployment = seed.environment('production');
  let demoCookie: string;
  let login: APIResponse;
  let denied: APIResponse[];
  const probe = await databaseProbe();
  try {
    let seeding: Awaited<ReturnType<typeof runBackend>>;
    await test.step('Given the production build and API are running with demo settings absent', async () => {
      const health = await request.get(`${productionApi}/api/health`);
      expect(health.status()).toBe(200);
    });
    await test.step('And the demo employee has a valid session in a separate isolated demo', async () => {
      const demoContext = await browser.newContext({ ignoreHTTPSErrors: true });
      try {
        const demoPage = await demoContext.newPage();
        await demoPage.goto(demoWeb);
        await signIn(demoPage, employee);
        demoCookie = await browserSession(demoPage);
        await expectIdentity(await request.get(`${demoApi}/v1/session`, { headers: { Cookie: demoCookie } }), employee);
      } finally {
        await demoContext.close();
      }
    });
    await test.step('When a signed-out visitor opens the production sign-in screen', async () => {
      await page.goto(productionWeb);
      await expect(heading(page, 'Sign in')).toBeVisible();
    });
    await test.step('Then the demo sign-in form is not offered', async () => {
      await expect(page.getByRole('region', { name: 'Demo sign-in' })).toHaveCount(0);
      await expect(page.getByLabel('Demo username', { exact: true })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Sign in to demo', exact: true })).toHaveCount(0);
    });
    await test.step('When the demo employee attempts demo sign-in against the production API', async () => {
      login = await request.post(`${productionApi}/v1/session/demo`, { data: credentials(employee) });
    });
    await test.step('Then the API responds with 404 and creates no session', async () => {
      expect(login.status()).toBe(404);
      expect(login.headersArray().some(({ name }) => name.toLowerCase() === 'set-cookie')).toBe(false);
      const session = await request.get(`${productionApi}/v1/session`);
      await expectDenied([session], 401);
    });
    await test.step('When the employee presents the isolated demo session to the production session and office directory APIs', async () => {
      denied = await protectedApis(request, productionApi, demoCookie);
    });
    await test.step('Then both APIs respond with 401 and reveal no session or office data', async () => {
      await expectDenied(denied, 401);
    });
    await test.step('When the demo seed command is run with the production configuration', async () => {
      seeding = await runBackend(['-m', 'demo.seed'], {
        APP_ENV: deployment.app_env, DEPLOYMENT_ENV: deployment.deployment_env, DATABASE_URL: probe.url,
      });
    });
    await test.step('Then it exits unsuccessfully before writing any demo data', async () => {
      expect(seeding.killed).toBe(false);
      expect(seeding.code, seeding.output).toEqual(expect.any(Number));
      expect(seeding.code, seeding.output).not.toBe(0);
      expect(probe.connections()).toBe(0);
    });
  } finally {
    await probe.close();
  }
});

test('A production deployment fails closed if demo mode is requested', { tag }, async ({ request }) => {
  const deployment = seed.environment('production-demo-request');
  const apiProbe = await databaseProbe();
  const seedProbe = await databaseProbe();
  try {
    let settings: NodeJS.ProcessEnv;
    let apiStart: Awaited<ReturnType<typeof runBackend>>;
    let seeding: Awaited<ReturnType<typeof runBackend>>;
    await test.step('Given a production-classified deployment configured to request demo mode with isolated demo inputs', async () => {
      settings = {
        APP_ENV: deployment.app_env, DEPLOYMENT_ENV: deployment.deployment_env,
        DEMO_EMPLOYEE_PASSWORD: credentials(employee).password, DEMO_FACILITIES_PASSWORD: credentials(facilities).password,
      };
    });
    await test.step('When the API and demo seed command are started independently with that configuration', async () => {
      [apiStart, seeding] = await Promise.all([
        runBackend(['-m', 'uvicorn', 'api.main:app', '--host', '127.0.0.1', '--port', new URL(rejectedApi).port],
          { ...settings, DEMO_DATABASE_URL: apiProbe.readerUrl }),
        runBackend(['-m', 'demo.seed'], { ...settings, DEMO_DATABASE_URL: seedProbe.url }),
      ]);
    });
    await test.step('Then the API refuses to start and serves no requests', async () => {
      expect(apiStart.killed).toBe(false);
      expect(apiStart.code, apiStart.output).toEqual(expect.any(Number));
      expect(apiStart.code, apiStart.output).not.toBe(0);
      expect(apiProbe.connections()).toBe(0);
      await expect(request.get(`${rejectedApi}/api/health`, { timeout: 2_000 })).rejects.toThrow(/ECONNREFUSED/);
    });
    await test.step('And the seed command exits unsuccessfully before writing any demo data', async () => {
      expect(seeding.killed).toBe(false);
      expect(seeding.code, seeding.output).toEqual(expect.any(Number));
      expect(seeding.code, seeding.output).not.toBe(0);
      expect(seedProbe.connections()).toBe(0);
    });
  } finally {
    await Promise.all([apiProbe.close(), seedProbe.close()]);
  }
});
