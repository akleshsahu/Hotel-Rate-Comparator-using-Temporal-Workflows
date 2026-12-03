import { NativeConnection, Worker } from '@temporalio/worker';
import * as activities from './activities';
import { TASK_QUEUE } from './client';

async function runWorker(): Promise<void> {
  const address = process.env.TEMPORAL_ADDRESS || 'localhost:7233';
  const namespace = process.env.TEMPORAL_NAMESPACE || 'default';

  const connection = await NativeConnection.connect({ address });

  const worker = await Worker.create({
    connection,
    namespace,
    taskQueue: TASK_QUEUE,
    workflowsPath: require.resolve('./workflows'),
    activities,
  });

  const shutdown = () => {
    console.log('[Temporal Worker] Shutting down gracefully...');
    worker.shutdown();
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  console.log(
    `[Temporal Worker] Connected to ${address} (namespace: ${namespace}) listening on task queue "${TASK_QUEUE}"`
  );

  try {
    await worker.run();
  } finally {
    await connection.close();
  }
}

runWorker().catch((err) => {
  console.error('[Temporal Worker] Fatal error:', err);
  process.exit(1);
});
