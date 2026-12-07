import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['PARKING_API_PROXY_TARGET', 'VITE_PARKING_']);
  const target = env.PARKING_API_PROXY_TARGET || 'http://127.0.0.1:8000';
  const proxy = {
    '^/api(?:/|\\?|$)': target,
    '^/v1(?:/|\\?|$)': target,
  };

  return {
    plugins: [react()],
    define: {
      'globalThis.PARKING_UI_CONFIG': JSON.stringify({
        demoMode: env.VITE_PARKING_DEMO === 'true' && mode !== 'production',
        companySignInPath: env.VITE_PARKING_COMPANY_SIGN_IN_PATH,
      }),
    },
    server: { proxy },
    preview: { proxy },
  };
});
