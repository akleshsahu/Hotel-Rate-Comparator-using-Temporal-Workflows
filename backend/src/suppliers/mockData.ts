import { SupplierHotel } from '../types';

export interface CityCatalog {
  supplierA: SupplierHotel[];
  supplierB: SupplierHotel[];
}

export const MOCK_HOTEL_CATALOG: Record<string, CityCatalog> = {
  'new york': {
    supplierA: [
      { hotelId: 'ny-101', name: 'Midtown Grand Hotel', price: 17500 },
      { hotelId: 'ny-102', name: 'Central Park View Suites', price: 23900 },
      { hotelId: 'ny-103', name: 'SoHo Boutique Inn', price: 19800 },
    ],
    supplierB: [
      { hotelId: 'ny-101', name: 'Midtown Grand Hotel', price: 16800 },
      { hotelId: 'ny-104', name: 'Hudson Riverside Stay', price: 18900 },
      { hotelId: 'ny-102', name: 'Central Park View Suites', price: 24500 },
    ],
  },
  london: {
    supplierA: [
      { hotelId: 'ldn-201', name: 'Kensington Royal Hotel', price: 15400 },
      { hotelId: 'ldn-202', name: 'Thames Bridge Lodge', price: 18200 },
    ],
    supplierB: [
      { hotelId: 'ldn-201', name: 'Kensington Royal Hotel', price: 16500 },
      { hotelId: 'ldn-203', name: 'Soho Square Residence', price: 17600 },
    ],
  },
  tokyo: {
    supplierA: [
      { hotelId: 'tyo-301', name: 'Shinjuku Horizon Hotel', price: 13200 },
      { hotelId: 'tyo-302', name: 'Ginza Zen Suites', price: 19500 },
    ],
    supplierB: [
      { hotelId: 'tyo-301', name: 'Shinjuku Horizon Hotel', price: 13200 },
      { hotelId: 'tyo-303', name: 'Shibuya Crossing Inn', price: 14600 },
    ],
  },
  paris: {
    supplierA: [
      { hotelId: 'par-401', name: 'Le Marais Charm Hotel', price: 16200 },
      { hotelId: 'par-402', name: 'Seine Lumiere Palace', price: 25800 },
    ],
    supplierB: [
      { hotelId: 'par-401', name: 'Le Marais Charm Hotel', price: 15100 },
      { hotelId: 'par-403', name: 'Montmartre Atelier Hotel', price: 17400 },
    ],
  },
  mumbai: {
    supplierA: [
      { hotelId: 'bom-501', name: 'Marine Drive Residency', price: 7200 },
      { hotelId: 'bom-502', name: 'Colaba Heritage Hotel', price: 9400 },
    ],
    supplierB: [
      { hotelId: 'bom-501', name: 'Marine Drive Residency', price: 7650 },
      { hotelId: 'bom-503', name: 'Bandra Bay Suites', price: 6800 },
    ],
  },
  delhi: {
    supplierA: [
      { hotelId: 'del-601', name: 'Connaught Grand Hotel', price: 6400 },
      { hotelId: 'del-602', name: 'Aerocity Premier Suites', price: 8500 },
    ],
    supplierB: [
      { hotelId: 'del-601', name: 'Connaught Grand Hotel', price: 6100 },
      { hotelId: 'del-603', name: 'Lutyens Courtyard Inn', price: 7800 },
    ],
  },
  bengaluru: {
    supplierA: [
      { hotelId: 'blr-701', name: 'Indiranagar Boutique Stay', price: 5200 },
      { hotelId: 'blr-702', name: 'MG Road Executive Suites', price: 7400 },
    ],
    supplierB: [
      { hotelId: 'blr-701', name: 'Indiranagar Boutique Stay', price: 5500 },
      { hotelId: 'blr-703', name: 'Koramangala Park Hotel', price: 4950 },
    ],
  },
  goa: {
    supplierA: [
      { hotelId: 'goa-801', name: 'Calangute Palm Resort', price: 6900 },
      { hotelId: 'goa-802', name: 'Candolim Sea Breeze Villas', price: 9800 },
    ],
    supplierB: [
      { hotelId: 'goa-801', name: 'Calangute Palm Resort', price: 6500 },
      { hotelId: 'goa-803', name: 'Anjuna Sunset Retreat', price: 7900 },
    ],
  },
};

export function getHotelsForCity(
  city: string,
  supplierKey: 'supplierA' | 'supplierB',
  nights: number
): SupplierHotel[] {
  const normalizedCity = city.trim().toLowerCase();
  const multiplier = Math.max(1, nights);
  const catalogEntry = MOCK_HOTEL_CATALOG[normalizedCity];

  if (catalogEntry) {
    return catalogEntry[supplierKey].map((hotel) => ({
      ...hotel,
      price: Math.round(hotel.price * multiplier * 100) / 100,
    }));
  }

  // Deterministic fallback for any custom city name (realistic INR nightly rates)
  const displayCity = city.trim();
  const baseA = 5800;
  const baseB = 5400;

  if (supplierKey === 'supplierA') {
    return [
      {
        hotelId: `${normalizedCity.replace(/\s+/g, '-')}-a1`,
        name: `${displayCity} Grand Plaza`,
        price: Math.round(baseA * multiplier * 100) / 100,
      },
      {
        hotelId: `${normalizedCity.replace(/\s+/g, '-')}-a2`,
        name: `${displayCity} Central Inn`,
        price: Math.round((baseA + 1800) * multiplier * 100) / 100,
      },
    ];
  }

  return [
    {
      hotelId: `${normalizedCity.replace(/\s+/g, '-')}-b1`,
      name: `${displayCity} Grand Plaza`,
      price: Math.round(baseB * multiplier * 100) / 100,
    },
    {
      hotelId: `${normalizedCity.replace(/\s+/g, '-')}-b2`,
      name: `${displayCity} Skyline Suites`,
      price: Math.round((baseB + 2200) * multiplier * 100) / 100,
    },
  ];
}

export function calculateNights(checkInDate?: string, checkOutDate?: string): number {
  if (!checkInDate || !checkOutDate) {
    return 1;
  }
  const start = Date.parse(checkInDate);
  const end = Date.parse(checkOutDate);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
    return 1;
  }
  const diffDays = Math.round((end - start) / (1000 * 60 * 60 * 24));
  return Math.max(1, diffDays);
}
