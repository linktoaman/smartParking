import { randomBytes } from 'node:crypto';
import { defineConfig, devices } from '@playwright/test';
import { demoApi, demoWeb, eligibilityApi, productionApi, productionWeb } from './support/deployments';

process.env.PARKING_E2E_EMPLOYEE_PASSWORD ??= randomBytes(24).toString('hex');
process.env.PARKING_E2E_FACILITIES_PASSWORD ??= randomBytes(24).toString('hex');

const serverOptions = { reuseExistingServer: false, timeout: 180_000 };

export default defineConfig({
  testDir: './tests',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  use: { baseURL: demoWeb, headless: true, ignoreHTTPSErrors: true, trace: 'on', screenshot: 'on', video: 'on' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { ...serverOptions, cwd: '../backend', command: 'bash ../e2e/support/start-api.sh demo 18100', url: `${demoApi}/api/health` },
    { ...serverOptions, cwd: '../backend', command: 'bash ../e2e/support/start-api.sh production 18101', url: `${productionApi}/api/health` },
    { ...serverOptions, cwd: '../backend', command: 'bash ../e2e/support/start-api.sh eligibility 18102', url: `${eligibilityApi}/api/health` },
    { ...serverOptions, cwd: '../frontend', command: 'bash ../e2e/support/start-web.sh demo 18110 18100', url: demoWeb, ignoreHTTPSErrors: true },
    { ...serverOptions, cwd: '../frontend', command: 'bash ../e2e/support/start-web.sh production 18111 18101', url: productionWeb, ignoreHTTPSErrors: true },
  ],
});
