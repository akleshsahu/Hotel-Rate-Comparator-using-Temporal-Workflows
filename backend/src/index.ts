import { createApp } from './server';
import { closeTemporalClient } from './temporal/client';

const PORT = Number(process.env.PORT || 4000);

const app = createApp();

const server = app.listen(PORT, () => {
  console.log(`[Backend] Hotel Rate Comparator API listening on http://localhost:${PORT}`);
  console.log(`[Backend] Search endpoint:    POST http://localhost:${PORT}/api/search-hotels`);
  console.log(`[Backend] Mock Supplier A:    GET  http://localhost:${PORT}/supplierA/hotels`);
  console.log(`[Backend] Mock Supplier B:    GET  http://localhost:${PORT}/supplierB/hotels`);
});

const shutdown = async () => {
  console.log('[Backend] Shutting down server...');
  server.close(async () => {
    await closeTemporalClient();
    process.exit(0);
  });
};

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
