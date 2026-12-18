import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const { PORT = '3001' } = loadEnv(mode, process.cwd(), '');
  if (!/^\d+$/.test(PORT) || Number(PORT) < 1 || Number(PORT) > 65535) {
    throw new Error('PORT must be a number between 1 and 65535.');
  }
  return {
    esbuild: { jsx: 'automatic' },
    server: { proxy: { '/api': `http://127.0.0.1:${PORT}` } },
  };
});
