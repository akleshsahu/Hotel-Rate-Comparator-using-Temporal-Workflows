export type SupplierName = 'Supplier A' | 'Supplier B';

export type SupplierBehaviorMode =
  | 'normal'
  | 'delay'
  | 'timeout'
  | 'empty'
  | 'error'
  | 'flaky';

export interface SupplierSimulationConfig {
  mode: SupplierBehaviorMode;
  delayMs?: number;
  failCount?: number;
}

export interface SearchFormData {
  city: string;
  checkInDate: string;
  checkOutDate: string;
  simulation?: {
    supplierA?: SupplierSimulationConfig;
    supplierB?: SupplierSimulationConfig;
  };
}

export interface HotelOffer {
  hotelId: string;
  name: string;
  price: number;
  supplier: SupplierName;
}

export interface SupplierAttemptSummary {
  supplier: SupplierName;
  status: 'success' | 'empty' | 'failed' | 'timed_out';
  hotelCount: number;
  error?: string;
}

export interface HotelSearchSuccessResponse {
  workflowId: string;
  found: true;
  hotelId: string;
  name: string;
  price: number;
  supplier: SupplierName;
  bestRate: HotelOffer;
  allOffers: HotelOffer[];
  supplierResults: SupplierAttemptSummary[];
}

export interface HotelSearchErrorResponse {
  workflowId?: string;
  error: string;
  message?: string;
  code?: string;
  cancelled?: boolean;
  supplierResults?: SupplierAttemptSummary[];
}
