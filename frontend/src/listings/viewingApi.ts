import { request } from '../api/client';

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
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED';
  createdAt: string;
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
};
