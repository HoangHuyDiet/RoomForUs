import { request } from '../api/client';
import { API_BASE_URL } from '../config/api';

export function listingImageSource(imageUrl: string) {
  const localImage =
    /^https?:\/\/(?:localhost|127\.0\.0\.1|10\.0\.2\.2)(?::\d+)?(\/api\/v1\/listing-images\/[\da-f-]{36})$/i.exec(
      imageUrl,
    );
  return localImage && API_BASE_URL ? API_BASE_URL + localImage[1] : imageUrl;
}

export type ListingStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED';
export type ListingInput = {
  title: string;
  description: string;
  provinceCity: string;
  wardCommune: string;
  streetAddress: string;
  latitude?: number | null;
  longitude?: number | null;
  clearLocation?: boolean;
  monthlyRent: number;
  areaM2: number;
  maxOccupants: number;
  roommateWanted?: boolean;
  availableSpots?: number | null;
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
  uploadImage: (
    token: string,
    file: { uri: string; type: string; name: string },
  ) => {
    const body = new FormData();
    body.append('file', file as unknown as Blob);
    return request<{ imageUrl: string }>('/listing-images', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token },
      body,
    });
  },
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
