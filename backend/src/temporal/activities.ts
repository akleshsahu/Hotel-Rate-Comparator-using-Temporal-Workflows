import { Context } from '@temporalio/activity';
import { ApplicationFailure } from '@temporalio/common';
import { SupplierFetchParams, SupplierHotel } from '../types';

const DEFAULT_BASE_URL = process.env.SUPPLIER_API_BASE_URL || 'http://localhost:4000';
const SUPPLIER_A_URL = process.env.SUPPLIER_A_URL || `${DEFAULT_BASE_URL}/supplierA/hotels`;
const SUPPLIER_B_URL = process.env.SUPPLIER_B_URL || `${DEFAULT_BASE_URL}/supplierB/hotels`;

interface SupplierApiResponse {
  supplier?: string;
  hotels?: SupplierHotel[];
  error?: string;
}

function buildSupplierUrl(baseUrl: string, params: SupplierFetchParams): string {
  const url = new URL(baseUrl);
  url.searchParams.set('city', params.city);
  url.searchParams.set('checkInDate', params.checkInDate);
  url.searchParams.set('checkOutDate', params.checkOutDate);

  const sim = params.simulation;
  if (sim) {
    if (sim.mode) url.searchParams.set('mode', sim.mode);
    if (sim.delayMs !== undefined) url.searchParams.set('delayMs', String(sim.delayMs));
    if (sim.failCount !== undefined) url.searchParams.set('failCount', String(sim.failCount));
    if (sim.fixedPrice !== undefined) url.searchParams.set('fixedPrice', String(sim.fixedPrice));
    if (sim.simulationKey) url.searchParams.set('simulationKey', sim.simulationKey);
  }

  return url.toString();
}

async function fetchSupplierHotels(
  endpointUrl: string,
  supplierLabel: string,
  params: SupplierFetchParams
): Promise<SupplierHotel[]> {
  const ctx = Context.current();
  const url = buildSupplierUrl(endpointUrl, params);

  // Heartbeat periodically so Temporal server immediately delivers cancellation
  // signals to this activity when a slow call times out or the user cancels.
  const heartbeatInterval = setInterval(() => {
    try {
      ctx.heartbeat({ supplier: supplierLabel, attempt: ctx.info.attempt });
    } catch {
      // Ignore heartbeat errors after activity exits
    }
  }, 400);

  try {
    ctx.heartbeat({ supplier: supplierLabel, attempt: ctx.info.attempt });

    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: ctx.cancellationSignal,
    });

    if (!response.ok) {
      let message = `${supplierLabel} returned HTTP ${response.status}`;
      try {
        const errorBody = (await response.json()) as SupplierApiResponse;
        if (errorBody?.error) {
          message = errorBody.error;
        }
      } catch {
        // Use default status message
      }

      // 4xx client errors are non-retryable; 5xx server errors are retried by Temporal
      if (response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429) {
        throw ApplicationFailure.nonRetryable(message, 'SUPPLIER_BAD_REQUEST');
      }
      throw new Error(message);
    }

    const payload = (await response.json()) as SupplierApiResponse | SupplierHotel[];
    if (Array.isArray(payload)) {
      return payload;
    }
    if (payload && Array.isArray(payload.hotels)) {
      return payload.hotels;
    }
    return [];
  } finally {
    clearInterval(heartbeatInterval);
  }
}

export async function fetchSupplierAHotels(params: SupplierFetchParams): Promise<SupplierHotel[]> {
  return fetchSupplierHotels(SUPPLIER_A_URL, 'Supplier A', params);
}

export async function fetchSupplierBHotels(params: SupplierFetchParams): Promise<SupplierHotel[]> {
  return fetchSupplierHotels(SUPPLIER_B_URL, 'Supplier B', params);
}
