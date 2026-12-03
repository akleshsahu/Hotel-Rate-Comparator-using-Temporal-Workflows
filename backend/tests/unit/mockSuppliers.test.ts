import request from 'supertest';
import { createApp } from '../../src/server';
import { resetFlakyCounters } from '../../src/suppliers/mockRouter';

describe('Mock Supplier APIs and Search Endpoint Validation', () => {
  const app = createApp();

  beforeEach(() => {
    resetFlakyCounters();
  });

  it('GET /supplierA/hotels returns hotel list with hotelId, name, and price', async () => {
    const res = await request(app).get('/supplierA/hotels').query({
      city: 'New York',
      checkInDate: '2026-06-01',
      checkOutDate: '2026-06-03',
      delayMs: '0',
    });

    expect(res.status).toBe(200);
    expect(res.body.supplier).toBe('Supplier A');
    expect(Array.isArray(res.body.hotels)).toBe(true);
    expect(res.body.hotels.length).toBeGreaterThan(0);
    expect(res.body.hotels[0]).toEqual(
      expect.objectContaining({
        hotelId: expect.any(String),
        name: expect.any(String),
        price: expect.any(Number),
      })
    );
  });

  it('GET /supplierB/hotels returns hotel list with hotelId, name, and price', async () => {
    const res = await request(app).get('/supplierB/hotels').query({
      city: 'London',
      checkInDate: '2026-06-01',
      checkOutDate: '2026-06-02',
      delayMs: '0',
    });

    expect(res.status).toBe(200);
    expect(res.body.supplier).toBe('Supplier B');
    expect(res.body.hotels.length).toBeGreaterThan(0);
  });

  it('returns 400 when city query parameter is missing', async () => {
    const res = await request(app).get('/supplierA/hotels');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/city/i);
  });

  it('simulates empty responses with mode=empty', async () => {
    const res = await request(app).get('/supplierA/hotels').query({
      city: 'Paris',
      mode: 'empty',
      delayMs: '0',
    });

    expect(res.status).toBe(200);
    expect(res.body.hotels).toEqual([]);
  });

  it('simulates server errors with mode=error', async () => {
    const res = await request(app).get('/supplierB/hotels').query({
      city: 'Paris',
      mode: 'error',
      delayMs: '0',
    });

    expect(res.status).toBe(500);
    expect(res.body.error).toMatch(/internal server error/i);
  });

  it('simulates delays with mode=delay', async () => {
    const start = Date.now();
    const res = await request(app).get('/supplierA/hotels').query({
      city: 'Tokyo',
      mode: 'delay',
      delayMs: '150',
    });
    const elapsed = Date.now() - start;

    expect(res.status).toBe(200);
    expect(elapsed).toBeGreaterThanOrEqual(130);
  });

  it('simulates flaky behavior (fails 2x then succeeds on 3rd attempt)', async () => {
    const query = {
      city: 'New York',
      mode: 'flaky',
      failCount: '2',
      delayMs: '0',
      simulationKey: 'flaky-test-key',
    };

    const first = await request(app).get('/supplierA/hotels').query(query);
    expect(first.status).toBe(503);

    const second = await request(app).get('/supplierA/hotels').query(query);
    expect(second.status).toBe(503);

    const third = await request(app).get('/supplierA/hotels').query(query);
    expect(third.status).toBe(200);
    expect(third.body.hotels.length).toBeGreaterThan(0);
  });

  it('POST /api/search-hotels validates required fields and date ordering', async () => {
    const missingCity = await request(app).post('/api/search-hotels').send({
      checkInDate: '2026-07-01',
      checkOutDate: '2026-07-03',
    });
    expect(missingCity.status).toBe(400);

    const invalidDates = await request(app).post('/api/search-hotels').send({
      city: 'Tokyo',
      checkInDate: '2026-07-05',
      checkOutDate: '2026-07-03',
    });
    expect(invalidDates.status).toBe(400);
    expect(invalidDates.body.error).toMatch(/after check-in/i);
  });
});
