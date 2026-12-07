import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import projectConfig from '../../frontend/vite.config.js';

export default (options) => {
  const config = projectConfig(options);
  const directory = process.env.PARKING_E2E_WEB_DIR;
  return {
    ...config,
    preview: {
      ...config.preview,
      https: {
        cert: readFileSync(join(directory, 'cert.pem')),
        key: readFileSync(join(directory, 'key.pem')),
      },
    },
  };
};
