import type { ViewingRequestStatus } from './viewingApi';

export const viewingStatusLabels: Record<ViewingRequestStatus, string> = {
  PENDING: 'Đang chờ',
  ACCEPTED: 'Đã chấp nhận',
  REJECTED: 'Đã từ chối',
  CANCELLED: 'Đã hủy',
};

export const viewingStatusBadgeColors: Record<
  ViewingRequestStatus,
  { backgroundColor: string; color: string }
> = {
  PENDING: { backgroundColor: '#FDF4E3', color: '#8A5A11' },
  ACCEPTED: { backgroundColor: '#EAF4ED', color: '#146B52' },
  REJECTED: { backgroundColor: '#FDECEC', color: '#A92827' },
  CANCELLED: { backgroundColor: '#EEF1EF', color: '#546961' },
};

export function formatViewingTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
