import { selectCheapestHotel } from '../../src/suppliers/rateSelector';

describe('selectCheapestHotel (unit)', () => {
  it('returns Supplier A when Supplier A is cheaper', () => {
    const result = selectCheapestHotel({
      supplierA: [{ hotelId: 'h1', name: 'Grand Hotel', price: 150 }],
      supplierB: [{ hotelId: 'h2', name: 'Grand Hotel', price: 180 }],
    });

    expect(result.bestRate).toEqual({
      hotelId: 'h1',
      name: 'Grand Hotel',
      price: 150,
      supplier: 'Supplier A',
    });
    expect(result.allOffers).toHaveLength(2);
  });

  it('returns Supplier B when Supplier B is cheaper', () => {
    const result = selectCheapestHotel({
      supplierA: [{ hotelId: 'h1', name: 'Grand Hotel', price: 220 }],
      supplierB: [{ hotelId: 'h2', name: 'Plaza Inn', price: 175 }],
    });

    expect(result.bestRate).toEqual({
      hotelId: 'h2',
      name: 'Plaza Inn',
      price: 175,
      supplier: 'Supplier B',
    });
  });

  it('picks Supplier A deterministically when both suppliers return the same rate', () => {
    const result = selectCheapestHotel({
      supplierA: [{ hotelId: 'h-a', name: 'Equal Rate Hotel', price: 199 }],
      supplierB: [{ hotelId: 'h-b', name: 'Equal Rate Hotel', price: 199 }],
    });

    expect(result.bestRate).toEqual({
      hotelId: 'h-a',
      name: 'Equal Rate Hotel',
      price: 199,
      supplier: 'Supplier A',
    });
  });

  it('uses available result when Supplier A returns empty', () => {
    const result = selectCheapestHotel({
      supplierA: [],
      supplierB: [
        { hotelId: 'b2', name: 'Luxury Suites', price: 300 },
        { hotelId: 'b1', name: 'Budget Stay', price: 110 },
      ],
    });

    expect(result.bestRate).toEqual({
      hotelId: 'b1',
      name: 'Budget Stay',
      price: 110,
      supplier: 'Supplier B',
    });
  });

  it('uses available result when Supplier B returns empty', () => {
    const result = selectCheapestHotel({
      supplierA: [{ hotelId: 'a1', name: 'City Lodge', price: 145 }],
      supplierB: [],
    });

    expect(result.bestRate).toEqual({
      hotelId: 'a1',
      name: 'City Lodge',
      price: 145,
      supplier: 'Supplier A',
    });
  });

  it('returns null bestRate when both suppliers return empty', () => {
    const result = selectCheapestHotel({
      supplierA: [],
      supplierB: [],
    });

    expect(result.bestRate).toBeNull();
    expect(result.allOffers).toEqual([]);
  });

  it('breaks ties within the same supplier deterministically by hotelId', () => {
    const result = selectCheapestHotel({
      supplierA: [
        { hotelId: 'hotel-z', name: 'Hotel Z', price: 150 },
        { hotelId: 'hotel-a', name: 'Hotel A', price: 150 },
      ],
      supplierB: [],
    });

    expect(result.bestRate?.hotelId).toBe('hotel-a');
  });
});
