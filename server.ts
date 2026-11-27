import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { startPlatformCluster } from './services/platform.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function main() {
  const cluster = await startPlatformCluster();
  const app = cluster.gatewayApp;

  // Serve generated editorial image assets and attached public assets in both dev and production
  app.use('/src/assets/images', express.static(path.resolve(__dirname, 'src/assets/images')));
  app.use('/assets', express.static(path.resolve(__dirname, 'public/assets')));

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      configFile: path.resolve(__dirname, 'vite.config.ts'),
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    // Fallback SPA index.html transform for direct route navigation
    app.use('*', async (req, res, next) => {
      try {
        const indexPath = path.resolve(__dirname, 'healthconnect-platform/frontend/index.html');
        const template = fs.readFileSync(indexPath, 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.info(`[HealthConnect] API Gateway + Frontend listening on http://0.0.0.0:${PORT}`);
    console.info(`[HealthConnect] Eureka Registry active at ${cluster.eureka.baseUrl}`);
  });

  const shutdown = async () => {
    server.close();
    await cluster.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[HealthConnect] Failed to start server:', err);
  process.exit(1);
});
