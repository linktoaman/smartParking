import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'PARKING_API_PROXY_TARGET');
  const target = env.PARKING_API_PROXY_TARGET || 'http://127.0.0.1:8000';
  const proxy = {
    '^/api(?:/|\\?|$)': target,
    '^/v1(?:/|\\?|$)': target,
  };

  return {
    plugins: [react()],
    server: { proxy },
    preview: { proxy },
  };
});
