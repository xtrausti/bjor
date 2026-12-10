import { resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const base = env.PUBLIC_BASE_URL ? new URL(env.PUBLIC_BASE_URL).pathname : '/';
  return {
    base,
    build: {
      rollupOptions: { input: { phone: resolve('index.html'), admin: resolve('admin.html') } },
    },
  };
});
