export const demoApi = 'http://127.0.0.1:18100';
export const productionApi = 'http://127.0.0.1:18101';
export const eligibilityApi = 'http://127.0.0.1:18102';
export const rejectedApi = 'http://127.0.0.1:18103';
export const demoWeb = 'https://127.0.0.1:18110';
export const productionWeb = 'https://127.0.0.1:18111';

export const databaseConfigured = Boolean(process.env.PARKING_E2E_DATABASE_MIGRATOR_URL
  && process.env.PARKING_E2E_DATABASE_SEEDER_URL && process.env.PARKING_E2E_DATABASE_READER_URL);
export const databaseRequired = 'The office directory requires a disposable PostgreSQL database; see e2e/README.md.';
