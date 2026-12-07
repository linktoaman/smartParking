import { execFile } from 'node:child_process';
import { createServer } from 'node:net';
import { resolve } from 'node:path';

export function runBackend(args: string[], overrides: NodeJS.ProcessEnv) {
  const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1' };
  for (const key of ['DATABASE_URL', 'DEMO_DATABASE_URL', 'DEMO_EMPLOYEE_PASSWORD', 'DEMO_FACILITIES_PASSWORD', 'API_DOCS_ENABLED']) {
    delete env[key];
  }
  return new Promise<{ code: number | string | null; output: string; killed: boolean }>((done) => {
    execFile(resolve(__dirname, '../.tmp/backend-venv/bin/python'), args, {
      cwd: resolve(__dirname, '../../backend'), env: { ...env, ...overrides }, timeout: 12_000,
    }, (error, stdout, stderr) => done({ code: error ? error.code ?? null : 0, output: stdout + stderr, killed: error?.killed === true }));
  });
}

export async function databaseProbe() {
  let connections = 0;
  const server = createServer((socket) => { connections += 1; socket.destroy(); });
  await new Promise<void>((ready, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', ready);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not bind the database probe');
  return {
    url: `postgresql://parking_demo_seeder@127.0.0.1:${address.port}/parking_demo`,
    readerUrl: `postgresql://parking_demo_reader@127.0.0.1:${address.port}/parking_demo`,
    connections: () => connections,
    close: () => new Promise<void>((done) => server.close(() => done())),
  };
}
