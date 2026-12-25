import { request } from '../api/client';
import type { ListingStatus } from './api';

export type ViewingRequestStatus =
  | 'PENDING'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'CANCELLED';
export type ViewingRequestActionStatus = Exclude<
  ViewingRequestStatus,
  'PENDING'
>;

export type ViewingRequestInput = {
  preferredAt: string;
  occupantCount: number;
  hasPets: boolean;
  note: string;
};

export type ViewingRequest = ViewingRequestInput & {
  id: string;
  listingId: string;
  requesterId: string;
  status: ViewingRequestStatus;
  createdAt: string;
  updatedAt?: string;
  listingTitle?: string | null;
  listingStatus?: ListingStatus | null;
  requesterName?: string | null;
};

export type ViewingRequestPage = {
  items: ViewingRequest[];
  page: number;
  size?: number;
  totalElements?: number;
  totalPages: number;
};

export const viewingApi = {
  create: (token: string, listingId: string, input: ViewingRequestInput) =>
    request<ViewingRequest>('/listings/' + listingId + '/viewing-requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token,
      },
      body: JSON.stringify(input),
    }),
  mine: (token: string, page: number) =>
    request<ViewingRequestPage>('/me/viewing-requests?page=' + page, {
      headers: { Authorization: 'Bearer ' + token },
    }),
  forListing: (token: string, listingId: string, page: number) =>
    request<ViewingRequestPage>(
      '/listings/' + listingId + '/viewing-requests?page=' + page,
      {
        headers: { Authorization: 'Bearer ' + token },
      },
    ),
  cancel: (token: string, requestId: string) =>
    request<ViewingRequest>('/me/viewing-requests/' + requestId + '/cancel', {
      method: 'PATCH',
      headers: { Authorization: 'Bearer ' + token },
    }),
  updateStatus: (
    token: string,
    requestId: string,
    status: ViewingRequestActionStatus,
  ) =>
    request<ViewingRequest>('/viewing-requests/' + requestId + '/status', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token,
      },
      body: JSON.stringify({ status }),
    }),
};
