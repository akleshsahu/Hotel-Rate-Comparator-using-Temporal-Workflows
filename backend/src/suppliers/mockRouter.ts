import { Router, Request, Response } from 'express';
import { SupplierBehaviorMode, SupplierHotel } from '../types';
import { calculateNights, getHotelsForCity } from './mockData';

const flakyAttemptCounters = new Map<string, number>();

export function resetFlakyCounters(): void {
  flakyAttemptCounters.clear();
}

function parseOptionalNumber(value: unknown): number | undefined {
  if (typeof value !== 'string' || value.trim() === '') {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function cancellableDelay(ms: number, req: Request): Promise<boolean> {
  if (ms <= 0) {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    let settled = false;
    const onClose = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(false);
      }
    };

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        req.off('close', onClose);
        resolve(true);
      }
    }, ms);

    req.once('close', onClose);
  });
}

function createSupplierHandler(supplierKey: 'supplierA' | 'supplierB') {
  const defaultNormalDelayMs = supplierKey === 'supplierA' ? 120 : 180;
  const supplierLabel = supplierKey === 'supplierA' ? 'Supplier A' : 'Supplier B';

  return async (req: Request, res: Response): Promise<void> => {
    const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
    const checkInDate =
      typeof req.query.checkInDate === 'string' ? req.query.checkInDate : undefined;
    const checkOutDate =
      typeof req.query.checkOutDate === 'string' ? req.query.checkOutDate : undefined;

    if (!city) {
      res.status(400).json({ error: 'Query parameter "city" is required' });
      return;
    }

    const mode = (
      typeof req.query.mode === 'string' ? req.query.mode : 'normal'
    ) as SupplierBehaviorMode;
    const explicitDelayMs = parseOptionalNumber(req.query.delayMs);
    const fixedPrice = parseOptionalNumber(req.query.fixedPrice);
    const failCount = parseOptionalNumber(req.query.failCount) ?? 2;
    const simulationKey =
      typeof req.query.simulationKey === 'string' && req.query.simulationKey.trim()
        ? req.query.simulationKey.trim()
        : `${supplierKey}:${city.toLowerCase()}:${checkInDate ?? ''}:${checkOutDate ?? ''}`;

    let delayMs = explicitDelayMs ?? defaultNormalDelayMs;
    if (mode === 'delay' && explicitDelayMs === undefined) {
      delayMs = 1500;
    } else if (mode === 'timeout' && explicitDelayMs === undefined) {
      delayMs = 8000; // Exceeds the 5s workflow timeout
    }

    const completedDelay = await cancellableDelay(delayMs, req);
    if (!completedDelay || res.writableEnded) {
      return;
    }

    if (mode === 'error') {
      res.status(500).json({
        error: `${supplierLabel} encountered an internal server error`,
      });
      return;
    }

    if (mode === 'flaky') {
      const currentAttempt = (flakyAttemptCounters.get(simulationKey) ?? 0) + 1;
      flakyAttemptCounters.set(simulationKey, currentAttempt);
      if (currentAttempt <= failCount) {
        res.status(503).json({
          error: `${supplierLabel} temporary failure (attempt ${currentAttempt}/${failCount})`,
        });
        return;
      }
    }

    if (mode === 'empty') {
      res.json({
        supplier: supplierLabel,
        hotels: [] as SupplierHotel[],
      });
      return;
    }

    const nights = calculateNights(checkInDate, checkOutDate);
    let hotels = getHotelsForCity(city, supplierKey, nights);

    if (fixedPrice !== undefined) {
      hotels = hotels.map((hotel, index) => ({
        ...hotel,
        price: index === 0 ? fixedPrice : fixedPrice + (index + 1) * 20,
      }));
    }

    res.json({
      supplier: supplierLabel,
      hotels,
    });
  };
}

export function createMockSuppliersRouter(): Router {
  const router = Router();

  router.get('/supplierA/hotels', createSupplierHandler('supplierA'));
  router.get('/supplierB/hotels', createSupplierHandler('supplierB'));

  router.post('/suppliers/reset', (_req, res) => {
    resetFlakyCounters();
    res.json({ ok: true });
  });

  return router;
}
