import express, { Express, Request, Response } from 'express';
import cors from 'cors';
import { v4 as uuidv4 } from 'uuid';
import { Client, WorkflowFailedError } from '@temporalio/client';
import { ApplicationFailure, CancelledFailure } from '@temporalio/common';
import { createMockSuppliersRouter } from './suppliers/mockRouter';
import { getTemporalClient, TASK_QUEUE } from './temporal/client';
import { HotelSearchInput, HotelSearchWorkflowResult } from './types';

export interface CreateAppOptions {
  getClient?: () => Promise<Client>;
  taskQueue?: string;
}

interface SearchRequestBody {
  city?: unknown;
  checkInDate?: unknown;
  checkOutDate?: unknown;
  requestId?: unknown;
  supplierTimeoutMs?: unknown;
  simulation?: HotelSearchInput['simulation'];
}

function validateSearchInput(raw: SearchRequestBody): {
  valid: true;
  input: HotelSearchInput;
  requestId?: string;
} | {
  valid: false;
  error: string;
} {
  const city = typeof raw.city === 'string' ? raw.city.trim() : '';
  const checkInDate = typeof raw.checkInDate === 'string' ? raw.checkInDate.trim() : '';
  const checkOutDate = typeof raw.checkOutDate === 'string' ? raw.checkOutDate.trim() : '';

  if (!city) {
    return { valid: false, error: 'City is required.' };
  }
  if (!checkInDate) {
    return { valid: false, error: 'Check-in date is required.' };
  }
  if (!checkOutDate) {
    return { valid: false, error: 'Check-out date is required.' };
  }

  const startMs = Date.parse(checkInDate);
  const endMs = Date.parse(checkOutDate);

  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    return { valid: false, error: 'Check-in and check-out dates must be valid dates.' };
  }
  if (endMs <= startMs) {
    return { valid: false, error: 'Check-out date must be after check-in date.' };
  }

  const input: HotelSearchInput = {
    city,
    checkInDate,
    checkOutDate,
    ...(typeof raw.supplierTimeoutMs === 'number' && raw.supplierTimeoutMs > 0
      ? { supplierTimeoutMs: raw.supplierTimeoutMs }
      : {}),
    ...(raw.simulation ? { simulation: raw.simulation } : {}),
  };

  const requestId =
    typeof raw.requestId === 'string' && raw.requestId.trim() ? raw.requestId.trim() : undefined;

  return { valid: true, input, requestId };
}

function isCancelledCause(cause: unknown): boolean {
  if (!cause || typeof cause !== 'object') {
    return false;
  }
  if (cause instanceof CancelledFailure) {
    return true;
  }
  const err = cause as { name?: string; cause?: unknown };
  if (err.name === 'CancelledFailure') {
    return true;
  }
  return err.cause ? isCancelledCause(err.cause) : false;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();
  const resolveClient = options.getClient ?? getTemporalClient;
  const taskQueue = options.taskQueue ?? TASK_QUEUE;

  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'hotel-rate-comparator-backend' });
  });

  // Mount Mock Supplier APIs: /supplierA/hotels and /supplierB/hotels
  app.use(createMockSuppliersRouter());

  const handleSearchHotels = async (req: Request, res: Response): Promise<void> => {
    const rawBody: SearchRequestBody =
      req.method === 'GET'
        ? {
            city: req.query.city,
            checkInDate: req.query.checkInDate,
            checkOutDate: req.query.checkOutDate,
            requestId: req.query.requestId,
          }
        : (req.body as SearchRequestBody) ?? {};

    const validation = validateSearchInput(rawBody);
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const sanitizedRequestId = validation.requestId
      ? validation.requestId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
      : uuidv4();
    const workflowId = `hotel-search-${sanitizedRequestId}`;

    let workflowFinished = false;
    let clientDisconnected = false;

    try {
      const client = await resolveClient();

      const handle = await client.workflow.start('hotelRateComparatorWorkflow', {
        taskQueue,
        workflowId,
        args: [validation.input],
      });

      const onClientClose = () => {
        if (!workflowFinished && !res.writableFinished) {
          clientDisconnected = true;
          handle.cancel().catch((cancelErr) => {
            console.warn(`[API] Failed to cancel workflow ${workflowId} on disconnect:`, cancelErr);
          });
        }
      };

      res.once('close', onClientClose);

      try {
        const result = (await handle.result()) as HotelSearchWorkflowResult;
        workflowFinished = true;
        res.off('close', onClientClose);

        if (clientDisconnected || res.writableEnded) {
          return;
        }

        if (!result.found || !result.bestRate) {
          res.status(404).json({
            workflowId,
            found: false,
            message: result.message || 'No hotels found',
            error: result.message || 'No hotels found',
            bestRate: null,
            allOffers: [],
            supplierResults: result.supplierResults,
          });
          return;
        }

        res.json({
          workflowId,
          found: true,
          hotelId: result.bestRate.hotelId,
          name: result.bestRate.name,
          price: result.bestRate.price,
          supplier: result.bestRate.supplier,
          bestRate: result.bestRate,
          allOffers: result.allOffers,
          supplierResults: result.supplierResults,
        });
      } catch (err) {
        workflowFinished = true;
        res.off('close', onClientClose);

        if (clientDisconnected || res.writableEnded) {
          return;
        }

        if (err instanceof WorkflowFailedError) {
          if (isCancelledCause(err.cause)) {
            res.status(499).json({
              workflowId,
              cancelled: true,
              error: 'Search was cancelled by the user.',
            });
            return;
          }

          if (err.cause instanceof ApplicationFailure && err.cause.type === 'SUPPLIERS_FAILED') {
            res.status(502).json({
              workflowId,
              error: err.cause.message || 'Both hotel suppliers failed to return rates.',
              code: 'SUPPLIERS_FAILED',
              supplierResults: err.cause.details ?? [],
            });
            return;
          }

          res.status(500).json({
            workflowId,
            error: err.cause?.message || err.message || 'Hotel search workflow failed.',
          });
          return;
        }

        throw err;
      }
    } catch (err) {
      if (res.writableEnded) {
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Unable to connect to Temporal workflow service.';
      console.error(`[API] Error handling /api/search-hotels (${workflowId}):`, err);
      res.status(503).json({
        workflowId,
        error: `Search service error: ${message}`,
      });
    }
  };

  app.post('/api/search-hotels', handleSearchHotels);
  app.get('/api/search-hotels', handleSearchHotels);

  app.post('/api/search-hotels/:workflowId/cancel', async (req: Request, res: Response) => {
    const rawWorkflowId = req.params.workflowId;
    const workflowId = Array.isArray(rawWorkflowId) ? rawWorkflowId[0] : rawWorkflowId;
    if (!workflowId) {
      res.status(400).json({ error: 'workflowId is required' });
      return;
    }

    try {
      const client = await resolveClient();
      const handle = client.workflow.getHandle(workflowId);
      await handle.cancel();
      res.json({ workflowId, status: 'cancellation_requested' });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(404).json({
        workflowId,
        error: `Could not cancel workflow: ${message}`,
      });
    }
  });

  return app;
}
