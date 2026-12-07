import { expect, test, type APIResponse } from '@playwright/test';
import { databaseConfigured, databaseRequired, demoApi } from '../../support/deployments';
import { browserSession, heading, scenarioSeed, signIn } from '../../support/foundation';

const seed = scenarioSeed('FAC-001');

test('The preview serves Office Parking and its seeded office directory', { tag: ['@FEAT-000', '@FAC-001'] }, async ({ page, request }) => {
  let health: APIResponse;
  let directory: APIResponse;
  const office = seed.selectedOffice();
  const chooser = page.getByRole('combobox', { name: 'Office', exact: true });

  await test.step('Given the isolated demo has a migrated directory seeded with the three sample offices', async () => {
    test.skip(!databaseConfigured, databaseRequired);
    expect(seed.environment('isolated-demo').app_env).toBe('demo');
    expect(seed.offices).toHaveLength(3);
  });
  await test.step('When the browser and API services start for preview', async () => {
    await page.goto('/');
    health = await request.get(`${demoApi}/api/health`);
  });
  await test.step('Then the Office Parking sign-in screen loads in the browser', async () => {
    await expect(page.getByRole('banner').getByText('Office Parking')).toBeVisible();
    await expect(heading(page, 'Sign in')).toBeVisible();
  });
  await test.step('And the public health API responds with 200 and reports that the service is OK without sign-in', async () => {
    expect(health.status()).toBe(200);
    expect(await health.json()).toMatchObject({ status: 'ok' });
  });
  await test.step('When the demo employee signs in and requests the office directory', async () => {
    await signIn(page, seed.actor('demo-employee'));
    const cookie = await browserSession(page);
    directory = await request.get(`${demoApi}/v1/offices`, { headers: { Cookie: cookie } });
  });
  await test.step('Then the directory API responds with 200 and returns exactly these offices and time zones', async () => {
    expect(directory.status()).toBe(200);
    const offices = await directory.json();
    expect(offices).toHaveLength(seed.offices.length);
    expect(offices).toEqual(expect.arrayContaining(seed.offices.map(({ name, time_zone }) => expect.objectContaining({ name, time_zone }))));
  });
  await test.step('And the Office chooser offers the same three offices', async () => {
    await expect(chooser).toBeVisible();
    await expect(chooser.getByRole('option')).toHaveCount(seed.offices.length);
    for (const record of seed.offices) {
      await expect(chooser.getByRole('option', { name: record.name, exact: true })).toHaveCount(1);
    }
  });
  await test.step('When the employee selects Denver · Union Office', async () => {
    await chooser.selectOption({ label: office.name });
  });
  await test.step('Then the footer names Denver · Union Office and shows its time zone', async () => {
    const footer = page.getByRole('contentinfo');
    await expect(footer).toContainText(office.name);
    await expect(footer).toContainText(office.time_zone);
  });
});
