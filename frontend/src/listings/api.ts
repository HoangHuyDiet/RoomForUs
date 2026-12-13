import { request } from '../api/client';

export type ListingStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED';
export type ListingInput = {
  title: string;
  description: string;
  provinceCity: string;
  wardCommune: string;
  streetAddress: string;
  monthlyRent: number;
  areaM2: number;
  maxOccupants: number;
  furnished: boolean;
  petsAllowed: boolean;
  photos: { imageUrl: string; sortOrder: number }[];
};
export type Listing = ListingInput & { id: string; status: ListingStatus };
type ListingPage = { items: Listing[]; page: number; totalPages: number };

function write(token: string, path: string, method: string, body: unknown) {
  return request<Listing>(path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + token,
    },
    body: JSON.stringify(body),
  });
}

export const listingApi = {
  mine: (token: string, page: number) =>
    request<ListingPage>('/me/listings?page=' + page, {
      headers: { Authorization: 'Bearer ' + token },
    }),
  create: (token: string, input: ListingInput) =>
    write(token, '/listings', 'POST', input),
  update: (token: string, id: string, input: ListingInput) =>
    write(token, '/listings/' + id, 'PUT', input),
  status: (
    token: string,
    id: string,
    status: Exclude<ListingStatus, 'DRAFT'>,
  ) => write(token, '/listings/' + id + '/status', 'PATCH', { status }),
};
