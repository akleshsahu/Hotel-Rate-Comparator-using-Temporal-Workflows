export type SupplierName = 'Supplier A' | 'Supplier B';

export interface SupplierHotel {
  hotelId: string;
  name: string;
  price: number;
}

export interface HotelOffer extends SupplierHotel {
  supplier: SupplierName;
}

export type SupplierBehaviorMode =
  | 'normal'
  | 'delay'
  | 'timeout'
  | 'empty'
  | 'error'
  | 'flaky';

export interface SupplierSimulationConfig {
  mode?: SupplierBehaviorMode;
  delayMs?: number;
  failCount?: number;
  fixedPrice?: number;
  simulationKey?: string;
}

export interface HotelSearchInput {
  city: string;
  checkInDate: string;
  checkOutDate: string;
  supplierTimeoutMs?: number;
  simulation?: {
    supplierA?: SupplierSimulationConfig;
    supplierB?: SupplierSimulationConfig;
  };
}

export type SupplierAttemptStatus = 'success' | 'empty' | 'failed' | 'timed_out';

export interface SupplierAttemptSummary {
  supplier: SupplierName;
  status: SupplierAttemptStatus;
  hotelCount: number;
  error?: string;
}

export interface HotelSearchWorkflowResult {
  found: boolean;
  message?: string;
  bestRate: HotelOffer | null;
  allOffers: HotelOffer[];
  supplierResults: SupplierAttemptSummary[];
}

export interface SupplierFetchParams {
  city: string;
  checkInDate: string;
  checkOutDate: string;
  simulation?: SupplierSimulationConfig;
}
