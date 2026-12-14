import { ApiError, request } from '../api/client';
import { listingImageSource } from './api';
import type { Listing } from './types';

type SavedListingResponse = {
  id: string;
  title: string;
  provinceCity: string;
  wardCommune: string;
  monthlyRent: number;
  areaM2: number;
  maxOccupants: number;
  photoUrl: string | null;
};

function toListing(value: SavedListingResponse): Listing {
  return {
    id: value.id,
    title: value.title,
    description: '',
    provinceCity: value.provinceCity,
    wardCommune: value.wardCommune,
    streetAddress: value.wardCommune,
    monthlyRent: value.monthlyRent,
    areaM2: value.areaM2,
    maxOccupants: value.maxOccupants,
    furnished: false,
    petsAllowed: false,
    photoUrls: value.photoUrl ? [listingImageSource(value.photoUrl)] : [],
  };
}

function authenticated(token: string) {
  return { Authorization: `Bearer ${token}` };
}

export const savedListingApi = {
  async list(token: string): Promise<Listing[]> {
    const values = await request<SavedListingResponse[]>('/saved-listings', {
      headers: authenticated(token),
    });
    return values.map(toListing);
  },

  save(token: string, listingId: string) {
    return request<null>(`/saved-listings/${encodeURIComponent(listingId)}`, {
      method: 'PUT',
      headers: authenticated(token),
    });
  },

  remove(token: string, listingId: string) {
    return request<null>(`/saved-listings/${encodeURIComponent(listingId)}`, {
      method: 'DELETE',
      headers: authenticated(token),
    });
  },
};

export function isUnauthorized(error: unknown) {
  return error instanceof ApiError && error.status === 401;
}
