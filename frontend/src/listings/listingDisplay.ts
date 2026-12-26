import type { ListingSummary } from './types';

export function money(value: number) {
  return value >= 1_000_000 && value % 1000 === 0
    ? (value / 1_000_000).toLocaleString('vi-VN') + ' triệu'
    : value.toLocaleString('vi-VN') + ' đ';
}

export function availabilityLabel(listing: ListingSummary) {
  if (!listing.roommateWanted) return 'Còn phòng';
  if (listing.availableSpots == null) return 'Ở ghép';
  return listing.availableSpots > 0 ? `Ở ghép · Còn ${listing.availableSpots} chỗ` : 'Ở ghép · Hết chỗ';
}
