import { distanceKm, located, withinRadius } from '../src/listings/location';
import { SAMPLE_LISTINGS } from '../src/listings/sampleListings';

const origin = { latitude: 0, longitude: 0 };

test('accepts zero coordinates but rejects missing, non-finite or out-of-range values', () => {
  expect(located(origin)).toBe(true);
  for (const point of [
    { latitude: 1 }, { ...origin, latitude: null }, { ...origin, latitude: NaN },
    { ...origin, longitude: Infinity }, { ...origin, longitude: -181 }, { ...origin, latitude: 91 },
  ]) expect(located(point)).toBe(false);
});

test('includes the boundary, sorts nearest first, and keeps the original list when disabled', () => {
  const near = { ...SAMPLE_LISTINGS[0], ...origin, latitude: 0.001 };
  const edge = { ...SAMPLE_LISTINGS[1], ...origin, longitude: 0.01 };
  const rows = [edge, SAMPLE_LISTINGS[2], near];
  const km = distanceKm(origin, edge);
  expect(km).toBeCloseTo(1.112, 3);
  expect(withinRadius(rows, origin, km)).toEqual([near, edge]);
  expect(withinRadius(rows, origin, 1)).toEqual([near]);
  expect(withinRadius(rows, null, 1)).toBe(rows);
});
