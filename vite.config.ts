import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { handleProxyRequest } from './scripts/media-proxy.mjs';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'dhakaflix-local-proxy',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url === '/health' || req.url?.startsWith('/proxy/') || req.url?.startsWith('/api/')) {
            handleProxyRequest(req, res).then((handled) => {
              if (!handled) next();
            });
            return;
          }
          next();
        });
      },
    },
  ],
  server: {
    host: true,
    port: 5173,
  },
});
