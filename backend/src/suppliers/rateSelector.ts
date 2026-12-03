import { HotelOffer, SupplierHotel, SupplierName } from '../types';

const SUPPLIER_PRIORITY: Record<SupplierName, number> = {
  'Supplier A': 0,
  'Supplier B': 1,
};

export interface RateComparisonInput {
  supplierA: SupplierHotel[];
  supplierB: SupplierHotel[];
}

export interface RateComparisonOutput {
  bestRate: HotelOffer | null;
  allOffers: HotelOffer[];
}

function isValidHotel(hotel: SupplierHotel): boolean {
  return (
    Boolean(hotel) &&
    typeof hotel.hotelId === 'string' &&
    typeof hotel.name === 'string' &&
    typeof hotel.price === 'number' &&
    Number.isFinite(hotel.price) &&
    hotel.price >= 0
  );
}

/**
 * Deterministically compares hotel offers across Supplier A and Supplier B.
 * Ordering rules:
 * 1. Lowest price first.
 * 2. On equal price, Supplier A is deterministically preferred over Supplier B.
 * 3. On equal price and same supplier, lexicographically smaller hotelId wins.
 */
export function selectCheapestHotel(input: RateComparisonInput): RateComparisonOutput {
  const offersA: HotelOffer[] = input.supplierA
    .filter(isValidHotel)
    .map((hotel) => ({ ...hotel, supplier: 'Supplier A' as const }));

  const offersB: HotelOffer[] = input.supplierB
    .filter(isValidHotel)
    .map((hotel) => ({ ...hotel, supplier: 'Supplier B' as const }));

  const allOffers = [...offersA, ...offersB].sort((a, b) => {
    if (a.price !== b.price) {
      return a.price - b.price;
    }
    const supplierDiff = SUPPLIER_PRIORITY[a.supplier] - SUPPLIER_PRIORITY[b.supplier];
    if (supplierDiff !== 0) {
      return supplierDiff;
    }
    return a.hotelId.localeCompare(b.hotelId);
  });

  return {
    bestRate: allOffers.length > 0 ? allOffers[0] : null,
    allOffers,
  };
}
