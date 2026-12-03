import {
  HotelSearchErrorResponse,
  HotelSearchSuccessResponse,
  SearchFormData,
} from './types';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

export class SearchApiError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly cancelled?: boolean;
  public readonly supplierResults?: HotelSearchErrorResponse['supplierResults'];

  constructor(message: string, status: number, payload?: Partial<HotelSearchErrorResponse>) {
    super(message);
    this.name = 'SearchApiError';
    this.status = status;
    this.code = payload?.code;
    this.cancelled = payload?.cancelled;
    this.supplierResults = payload?.supplierResults;
  }
}

export async function searchHotels(
  params: SearchFormData,
  options: { requestId: string; signal?: AbortSignal }
): Promise<HotelSearchSuccessResponse> {
  const response = await fetch(`${API_BASE}/api/search-hotels`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      city: params.city,
      checkInDate: params.checkInDate,
      checkOutDate: params.checkOutDate,
      requestId: options.requestId,
      ...(params.simulation ? { simulation: params.simulation } : {}),
    }),
    signal: options.signal,
  });

  const data = (await response.json()) as HotelSearchSuccessResponse | HotelSearchErrorResponse;

  if (!response.ok) {
    const errData = data as HotelSearchErrorResponse;
    throw new SearchApiError(
      errData.error || errData.message || `Request failed with status ${response.status}`,
      response.status,
      errData
    );
  }

  return data as HotelSearchSuccessResponse;
}

export async function cancelHotelSearch(workflowId: string): Promise<void> {
  try {
    await fetch(`${API_BASE}/api/search-hotels/${encodeURIComponent(workflowId)}/cancel`, {
      method: 'POST',
    });
  } catch {
    // Best-effort cancellation; HTTP abort also triggers cancellation on the backend.
  }
}
