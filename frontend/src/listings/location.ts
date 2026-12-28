import type { Listing } from './types';

export type Point = { latitude: number; longitude: number };
export type Pin = Listing & Point;

export function located(value: { latitude?: number | null; longitude?: number | null }): value is Point {
  const { latitude, longitude } = value;
  return typeof latitude === 'number' && Math.abs(latitude) <= 90 &&
    typeof longitude === 'number' && Math.abs(longitude) <= 180;
}

export function distanceKm(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const h = Math.sin((a.latitude - b.latitude) * rad / 2) ** 2 +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) *
    Math.sin((a.longitude - b.longitude) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function withinRadius(rows: Listing[], origin: Point | null, radius: number) {
  if (!origin) return rows;
  return rows.filter((row): row is Pin => located(row))
    .map(row => ({ row, km: distanceKm(origin, row) }))
    .filter(item => item.km <= radius)
    .sort((a, b) => a.km - b.km)
    .map(item => item.row);
}
