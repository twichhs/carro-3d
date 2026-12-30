import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

const aqui = import.meta.dirname;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5182,
    strictPort: true,
    fs: { allow: [aqui, resolve(aqui, '../comum'), resolve(aqui, '../node_modules')] },
  },
  // `npm run carro-celular`: o app pronto, para abrir no telefone pelo Wi-Fi
  preview: { port: 5183, strictPort: true },
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 1100 },
  test: { include: ['testes/**/*.test.ts'] },
});
