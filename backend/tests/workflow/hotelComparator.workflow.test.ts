import { Context } from '@temporalio/activity';
import { WorkflowFailedError } from '@temporalio/client';
import { ApplicationFailure, CancelledFailure } from '@temporalio/common';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { bundleWorkflowCode, Worker, WorkflowBundleWithSourceMap } from '@temporalio/worker';
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';
import { createApp } from '../../src/server';
import { hotelRateComparatorWorkflow } from '../../src/temporal/workflows';
import { HotelSearchInput, SupplierFetchParams, SupplierHotel } from '../../src/types';

const TASK_QUEUE = 'test-hotel-rate-comparator';

const baseSearchInput: HotelSearchInput = {
  city: 'New York',
  checkInDate: '2026-08-10',
  checkOutDate: '2026-08-12',
};

describe('hotelRateComparatorWorkflow (Temporal Workflow Scenarios)', () => {
  let testEnv: TestWorkflowEnvironment;
  let workflowBundle: WorkflowBundleWithSourceMap;

  beforeAll(async () => {
    [testEnv, workflowBundle] = await Promise.all([
      TestWorkflowEnvironment.createTimeSkipping(),
      bundleWorkflowCode({
        workflowsPath: require.resolve('../../src/temporal/workflows'),
      }),
    ]);
  });

  afterAll(async () => {
    await testEnv?.teardown();
  });

  async function runWorkflowWithMocks(
    activities: {
      fetchSupplierAHotels: (params: SupplierFetchParams) => Promise<SupplierHotel[]>;
      fetchSupplierBHotels: (params: SupplierFetchParams) => Promise<SupplierHotel[]>;
    },
    input: HotelSearchInput = baseSearchInput
  ) {
    const worker = await Worker.create({
      connection: testEnv.nativeConnection,
      taskQueue: TASK_QUEUE,
      workflowBundle,
      activities,
    });

    return worker.runUntil(
      testEnv.client.workflow.execute(hotelRateComparatorWorkflow, {
        taskQueue: TASK_QUEUE,
        workflowId: `test-hotel-search-${uuidv4()}`,
        args: [input],
      })
    );
  }

  describe('Basic Scenarios', () => {
    it('1. Supplier A cheaper -> returns Supplier A result', async () => {
      const result = await runWorkflowWithMocks({
        fetchSupplierAHotels: async () => [
          { hotelId: 'ny-a1', name: 'Midtown Grand', price: 180 },
          { hotelId: 'ny-a2', name: 'Park Suites', price: 240 },
        ],
        fetchSupplierBHotels: async () => [
          { hotelId: 'ny-b1', name: 'Midtown Grand', price: 210 },
          { hotelId: 'ny-b2', name: 'Harbor Inn', price: 225 },
        ],
      });

      expect(result.found).toBe(true);
      expect(result.bestRate).toEqual({
        hotelId: 'ny-a1',
        name: 'Midtown Grand',
        price: 180,
        supplier: 'Supplier A',
      });
    });

    it('2. Supplier B cheaper -> returns Supplier B result', async () => {
      const result = await runWorkflowWithMocks({
        fetchSupplierAHotels: async () => [
          { hotelId: 'ny-a1', name: 'Midtown Grand', price: 230 },
        ],
        fetchSupplierBHotels: async () => [
          { hotelId: 'ny-b1', name: 'SoHo Loft Hotel', price: 165 },
        ],
      });

      expect(result.found).toBe(true);
      expect(result.bestRate).toEqual({
        hotelId: 'ny-b1',
        name: 'SoHo Loft Hotel',
        price: 165,
        supplier: 'Supplier B',
      });
    });

    it('3. Both return same rate -> picks deterministically (Supplier A)', async () => {
      const result = await runWorkflowWithMocks({
        fetchSupplierAHotels: async () => [
          { hotelId: 'same-a', name: 'Twin Rate Hotel', price: 199 },
        ],
        fetchSupplierBHotels: async () => [
          { hotelId: 'same-b', name: 'Twin Rate Hotel', price: 199 },
        ],
      });

      expect(result.found).toBe(true);
      expect(result.bestRate).toEqual({
        hotelId: 'same-a',
        name: 'Twin Rate Hotel',
        price: 199,
        supplier: 'Supplier A',
      });
    });

    it('4. Supplier A fails, Supplier B succeeds -> returns Supplier B result', async () => {
      const result = await runWorkflowWithMocks({
        fetchSupplierAHotels: async () => {
          throw ApplicationFailure.nonRetryable('Supplier A unavailable');
        },
        fetchSupplierBHotels: async () => [
          { hotelId: 'ny-b1', name: 'Reliable Inn', price: 205 },
        ],
      });

      expect(result.found).toBe(true);
      expect(result.bestRate).toEqual({
        hotelId: 'ny-b1',
        name: 'Reliable Inn',
        price: 205,
        supplier: 'Supplier B',
      });
      expect(result.supplierResults).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ supplier: 'Supplier A', status: 'failed' }),
          expect.objectContaining({ supplier: 'Supplier B', status: 'success', hotelCount: 1 }),
        ])
      );
    });

    it('5. Both suppliers fail -> workflow returns error', async () => {
      await expect(
        runWorkflowWithMocks({
          fetchSupplierAHotels: async () => {
            throw ApplicationFailure.nonRetryable('Supplier A 500');
          },
          fetchSupplierBHotels: async () => {
            throw ApplicationFailure.nonRetryable('Supplier B 503');
          },
        })
      ).rejects.toThrow(WorkflowFailedError);

      try {
        await runWorkflowWithMocks({
          fetchSupplierAHotels: async () => {
            throw ApplicationFailure.nonRetryable('Supplier A down');
          },
          fetchSupplierBHotels: async () => {
            throw ApplicationFailure.nonRetryable('Supplier B down');
          },
        });
      } catch (err) {
        expect(err).toBeInstanceOf(WorkflowFailedError);
        const wfErr = err as WorkflowFailedError;
        expect(wfErr.cause).toBeInstanceOf(ApplicationFailure);
        expect((wfErr.cause as ApplicationFailure).type).toBe('SUPPLIERS_FAILED');
      }
    });

    it('6. One returns empty -> uses available result', async () => {
      const result = await runWorkflowWithMocks({
        fetchSupplierAHotels: async () => [],
        fetchSupplierBHotels: async () => [
          { hotelId: 'ny-b9', name: 'Only Available Hotel', price: 172 },
        ],
      });

      expect(result.found).toBe(true);
      expect(result.bestRate).toEqual({
        hotelId: 'ny-b9',
        name: 'Only Available Hotel',
        price: 172,
        supplier: 'Supplier B',
      });
    });

    it('7. Both return empty -> returns "No hotels found"', async () => {
      const result = await runWorkflowWithMocks({
        fetchSupplierAHotels: async () => [],
        fetchSupplierBHotels: async () => [],
      });

      expect(result.found).toBe(false);
      expect(result.bestRate).toBeNull();
      expect(result.message).toBe('No hotels found');
    });
  });

  describe('Advanced Scenarios', () => {
    it('8. One supplier takes >5s to respond -> cancels slow activity and proceeds with one result', async () => {
      let slowActivityStarted!: () => void;
      const slowStartedPromise = new Promise<void>((resolve) => {
        slowActivityStarted = resolve;
      });
      let slowActivityCancelled = false;

      const worker = await Worker.create({
        connection: testEnv.nativeConnection,
        taskQueue: TASK_QUEUE,
        workflowBundle,
        activities: {
          fetchSupplierAHotels: async () => [
            { hotelId: 'fast-a1', name: 'Quick Response Hotel', price: 195 },
          ],
          fetchSupplierBHotels: async () => {
            const ctx = Context.current();
            slowActivityStarted();
            const hb = setInterval(() => {
              try {
                ctx.heartbeat();
              } catch {
                // ignore
              }
            }, 50);

            try {
              await ctx.sleep(10_000);
              return [{ hotelId: 'slow-b1', name: 'Too Slow Bargain', price: 99 }];
            } catch (err) {
              if (ctx.cancellationSignal.aborted) {
                slowActivityCancelled = true;
              }
              throw err;
            } finally {
              clearInterval(hb);
            }
          },
        },
      });

      const result = await worker.runUntil(async () => {
        const handle = await testEnv.client.workflow.start(hotelRateComparatorWorkflow, {
          taskQueue: TASK_QUEUE,
          workflowId: `test-slow-supplier-${uuidv4()}`,
          args: [baseSearchInput],
        });

        await slowStartedPromise;
        // Fast-forward past the 5s supplier timeout in Temporal test server
        await testEnv.sleep('5100ms');

        const outcome = await handle.result();
        // Give heartbeat cancellation signal a brief real-time moment to be observed
        await new Promise((r) => setTimeout(r, 150));
        return outcome;
      });

      expect(result.found).toBe(true);
      expect(result.bestRate).toEqual({
        hotelId: 'fast-a1',
        name: 'Quick Response Hotel',
        price: 195,
        supplier: 'Supplier A',
      });
      expect(result.supplierResults).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ supplier: 'Supplier A', status: 'success' }),
          expect.objectContaining({ supplier: 'Supplier B', status: 'timed_out' }),
        ])
      );
      expect(slowActivityCancelled).toBe(true);
    });

    it('9. Supplier A fails 2x before success -> still succeeds within retry policy', async () => {
      let supplierAAttempts = 0;

      const result = await runWorkflowWithMocks({
        fetchSupplierAHotels: async () => {
          supplierAAttempts += 1;
          if (supplierAAttempts <= 2) {
            throw new Error(`Transient error on attempt ${supplierAAttempts}`);
          }
          return [{ hotelId: 'retry-a1', name: 'Resilient Grand Hotel', price: 140 }];
        },
        fetchSupplierBHotels: async () => [
          { hotelId: 'b1', name: 'Standard Hotel', price: 210 },
        ],
      });

      expect(supplierAAttempts).toBe(3);
      expect(result.found).toBe(true);
      expect(result.bestRate).toEqual({
        hotelId: 'retry-a1',
        name: 'Resilient Grand Hotel',
        price: 140,
        supplier: 'Supplier A',
      });
    });

    it('10. User cancels the request mid-way -> workflow stops gracefully as CANCELLED', async () => {
      let startedCount = 0;
      let resolveBothStarted!: () => void;
      const bothStarted = new Promise<void>((resolve) => {
        resolveBothStarted = resolve;
      });

      let cancelledA = false;
      let cancelledB = false;

      const makeCancellableSlowActivity = (onCancel: () => void) => async () => {
        const ctx = Context.current();
        startedCount += 1;
        if (startedCount === 2) {
          resolveBothStarted();
        }

        const hb = setInterval(() => {
          try {
            ctx.heartbeat();
          } catch {
            // ignore
          }
        }, 50);

        try {
          await ctx.sleep(30_000);
          return [{ hotelId: 'never', name: 'Never Returned', price: 100 }];
        } catch (err) {
          if (ctx.cancellationSignal.aborted) {
            onCancel();
          }
          throw err;
        } finally {
          clearInterval(hb);
        }
      };

      const worker = await Worker.create({
        connection: testEnv.nativeConnection,
        taskQueue: TASK_QUEUE,
        workflowBundle,
        activities: {
          fetchSupplierAHotels: makeCancellableSlowActivity(() => {
            cancelledA = true;
          }),
          fetchSupplierBHotels: makeCancellableSlowActivity(() => {
            cancelledB = true;
          }),
        },
      });

      await worker.runUntil(async () => {
        const handle = await testEnv.client.workflow.start(hotelRateComparatorWorkflow, {
          taskQueue: TASK_QUEUE,
          workflowId: `test-user-cancel-${uuidv4()}`,
          args: [baseSearchInput],
        });

        await bothStarted;
        await handle.cancel();

        let caughtError: unknown;
        try {
          await handle.result();
        } catch (err) {
          caughtError = err;
        }

        expect(caughtError).toBeInstanceOf(WorkflowFailedError);
        const wfErr = caughtError as WorkflowFailedError;
        expect(wfErr.cause).toBeInstanceOf(CancelledFailure);

        const description = await handle.describe();
        expect(description.status.name).toBe('CANCELLED');

        // Give heartbeat cancellation notifications a moment to deliver to activities
        await new Promise((r) => setTimeout(r, 150));
      });

      expect(cancelledA).toBe(true);
      expect(cancelledB).toBe(true);
    });
  });

  describe('Express API + Temporal Integration', () => {
    it('POST /api/search-hotels executes workflow and returns cheapest hotel', async () => {
      const app = createApp({
        getClient: async () => testEnv.client,
        taskQueue: TASK_QUEUE,
      });

      const worker = await Worker.create({
        connection: testEnv.nativeConnection,
        taskQueue: TASK_QUEUE,
        workflowBundle,
        activities: {
          fetchSupplierAHotels: async () => [
            { hotelId: 'api-a1', name: 'API Grand Hotel', price: 250 },
          ],
          fetchSupplierBHotels: async () => [
            { hotelId: 'api-b1', name: 'API Value Inn', price: 175 },
          ],
        },
      });

      const response = await worker.runUntil(
        request(app).post('/api/search-hotels').send(baseSearchInput)
      );

      expect(response.status).toBe(200);
      expect(response.body).toEqual(
        expect.objectContaining({
          found: true,
          hotelId: 'api-b1',
          name: 'API Value Inn',
          price: 175,
          supplier: 'Supplier B',
        })
      );
    });

    it('POST /api/search-hotels returns 404 "No hotels found" when both suppliers return empty', async () => {
      const app = createApp({
        getClient: async () => testEnv.client,
        taskQueue: TASK_QUEUE,
      });

      const worker = await Worker.create({
        connection: testEnv.nativeConnection,
        taskQueue: TASK_QUEUE,
        workflowBundle,
        activities: {
          fetchSupplierAHotels: async () => [],
          fetchSupplierBHotels: async () => [],
        },
      });

      const response = await worker.runUntil(
        request(app).post('/api/search-hotels').send(baseSearchInput)
      );

      expect(response.status).toBe(404);
      expect(response.body.message).toBe('No hotels found');
    });

    it('POST /api/search-hotels returns 502 when both suppliers fail', async () => {
      const app = createApp({
        getClient: async () => testEnv.client,
        taskQueue: TASK_QUEUE,
      });

      const worker = await Worker.create({
        connection: testEnv.nativeConnection,
        taskQueue: TASK_QUEUE,
        workflowBundle,
        activities: {
          fetchSupplierAHotels: async () => {
            throw ApplicationFailure.nonRetryable('A error');
          },
          fetchSupplierBHotels: async () => {
            throw ApplicationFailure.nonRetryable('B error');
          },
        },
      });

      const response = await worker.runUntil(
        request(app).post('/api/search-hotels').send(baseSearchInput)
      );

      expect(response.status).toBe(502);
      expect(response.body.code).toBe('SUPPLIERS_FAILED');
    });
  });
});
