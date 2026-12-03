import {
  ActivityCancellationType,
  ApplicationFailure,
  CancellationScope,
  isCancellation,
  proxyActivities,
  sleep,
  workflowInfo,
} from '@temporalio/workflow';
import type * as activities from './activities';
import { selectCheapestHotel } from '../suppliers/rateSelector';
import {
  HotelSearchInput,
  HotelSearchWorkflowResult,
  SupplierAttemptSummary,
  SupplierHotel,
  SupplierName,
} from '../types';

export const DEFAULT_SUPPLIER_TIMEOUT_MS = 5000;

const { fetchSupplierAHotels, fetchSupplierBHotels } = proxyActivities<typeof activities>({
  startToCloseTimeout: '15 seconds',
  cancellationType: ActivityCancellationType.TRY_CANCEL,
  retry: {
    initialInterval: '200ms',
    backoffCoefficient: 2,
    maximumInterval: '2s',
    maximumAttempts: 3,
  },
});

interface SupplierFetchOutcome {
  supplier: SupplierName;
  status: 'success' | 'empty' | 'failed' | 'timed_out';
  hotels: SupplierHotel[];
  error?: string;
}

async function fetchSupplierWithTimeout(
  supplier: SupplierName,
  invokeActivity: () => Promise<SupplierHotel[]>,
  timeoutMs: number
): Promise<SupplierFetchOutcome> {
  const activityScope = new CancellationScope();
  const timerScope = new CancellationScope();

  const activityPromise = activityScope.run(invokeActivity);
  const timerPromise = timerScope.run(() => sleep(timeoutMs));

  try {
    const raceResult = await Promise.race([
      activityPromise.then((hotels) => ({ kind: 'completed' as const, hotels })),
      timerPromise.then(() => ({ kind: 'timeout' as const })),
    ]);

    if (raceResult.kind === 'timeout') {
      activityScope.cancel();
      activityPromise.catch(() => {});
      return {
        supplier,
        status: 'timed_out',
        hotels: [],
        error: `${supplier} timed out after ${timeoutMs}ms`,
      };
    }

    timerScope.cancel();
    timerPromise.catch(() => {});

    const hotels = Array.isArray(raceResult.hotels) ? raceResult.hotels : [];
    return {
      supplier,
      status: hotels.length > 0 ? 'success' : 'empty',
      hotels,
    };
  } catch (err) {
    timerScope.cancel();
    timerPromise.catch(() => {});
    activityScope.cancel();
    activityPromise.catch(() => {});

    // If the parent workflow itself was cancelled (e.g., user cancelled mid-way),
    // rethrow cancellation so Temporal stops the workflow gracefully as CANCELLED.
    if (isCancellation(err) && CancellationScope.current().consideredCancelled) {
      throw err;
    }

    return {
      supplier,
      status: 'failed',
      hotels: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function hotelRateComparatorWorkflow(
  input: HotelSearchInput
): Promise<HotelSearchWorkflowResult> {
  const timeoutMs = input.supplierTimeoutMs ?? DEFAULT_SUPPLIER_TIMEOUT_MS;
  const runKey = workflowInfo().workflowId;

  const supplierAParams = {
    city: input.city,
    checkInDate: input.checkInDate,
    checkOutDate: input.checkOutDate,
    simulation: input.simulation?.supplierA
      ? {
          ...input.simulation.supplierA,
          simulationKey: input.simulation.supplierA.simulationKey ?? `${runKey}:A`,
        }
      : undefined,
  };

  const supplierBParams = {
    city: input.city,
    checkInDate: input.checkInDate,
    checkOutDate: input.checkOutDate,
    simulation: input.simulation?.supplierB
      ? {
          ...input.simulation.supplierB,
          simulationKey: input.simulation.supplierB.simulationKey ?? `${runKey}:B`,
        }
      : undefined,
  };

  // Query Supplier A and Supplier B in parallel
  const [outcomeA, outcomeB] = await Promise.all([
    fetchSupplierWithTimeout(
      'Supplier A',
      () => fetchSupplierAHotels(supplierAParams),
      timeoutMs
    ),
    fetchSupplierWithTimeout(
      'Supplier B',
      () => fetchSupplierBHotels(supplierBParams),
      timeoutMs
    ),
  ]);

  const supplierResults: SupplierAttemptSummary[] = [outcomeA, outcomeB].map((outcome) => ({
    supplier: outcome.supplier,
    status: outcome.status,
    hotelCount: outcome.hotels.length,
    ...(outcome.error ? { error: outcome.error } : {}),
  }));

  const { bestRate, allOffers } = selectCheapestHotel({
    supplierA: outcomeA.hotels,
    supplierB: outcomeB.hotels,
  });

  if (bestRate) {
    return {
      found: true,
      bestRate,
      allOffers,
      supplierResults,
    };
  }

  const succeededCount = [outcomeA, outcomeB].filter(
    (o) => o.status === 'success' || o.status === 'empty'
  ).length;

  if (succeededCount === 0) {
    throw ApplicationFailure.nonRetryable(
      'Both hotel suppliers failed to return rates',
      'SUPPLIERS_FAILED',
      supplierResults
    );
  }

  return {
    found: false,
    message: 'No hotels found',
    bestRate: null,
    allOffers: [],
    supplierResults,
  };
}
