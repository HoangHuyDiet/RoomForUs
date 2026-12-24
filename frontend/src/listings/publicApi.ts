import { request } from '../api/client';
import { listingImageSource } from './api';
import type { Listing, ListingFilters } from './types';
import { EMPTY_FILTERS, parsePrice } from './types';

type ListingPhoto = { imageUrl: string; sortOrder: number };

type PublicListingResponse = {
  ownerVerified?: boolean | null;
  id: string;
  title: string;
  description: string;
  provinceCity: string;
  wardCommune: string;
  streetAddress: string;
  latitude?: number | null;
  longitude?: number | null;
  monthlyRent: number;
  areaM2: number;
  maxOccupants: number;
  roommateWanted?: boolean;
  availableSpots?: number | null;
  furnished: boolean;
  petsAllowed: boolean;
  status: 'DRAFT' | 'PUBLISHED' | 'CLOSED';
  photos: ListingPhoto[];
};

function toListing(value: PublicListingResponse): Listing {
  return {
    ownerVerified: value.ownerVerified ?? undefined,
    id: value.id,
    title: value.title,
    description: value.description,
    provinceCity: value.provinceCity,
    wardCommune: value.wardCommune,
    streetAddress: value.streetAddress,
    latitude: value.latitude,
    longitude: value.longitude,
    monthlyRent: value.monthlyRent,
    areaM2: value.areaM2,
    maxOccupants: value.maxOccupants,
    roommateWanted: value.roommateWanted,
    availableSpots: value.availableSpots,
    furnished: Boolean(value.furnished),
    petsAllowed: Boolean(value.petsAllowed),
    photoUrls: [...(value.photos ?? [])]
      .sort((first, second) => first.sortOrder - second.sortOrder)
      .map(photo => listingImageSource(photo.imageUrl)),
  };
}

function queryString(filters: ListingFilters) {
  const query: string[] = [];
  const keyword = filters.q.trim();
  const area = filters.area.trim();
  const minimum = parsePrice(filters.minPrice);
  const maximum = parsePrice(filters.maxPrice);
  if (keyword) query.push(`q=${encodeURIComponent(keyword)}`);
  if (filters.roommateOnly) query.push('roommateOnly=true');
  if (area) query.push(`area=${encodeURIComponent(area)}`);
  if (minimum !== undefined) query.push(`minPrice=${minimum}`);
  if (maximum !== undefined) query.push(`maxPrice=${maximum}`);
  if (filters.occupants !== null) query.push(`occupants=${filters.occupants}`);
  if (filters.petsAllowed !== null) query.push(`petsAllowed=${filters.petsAllowed}`);
  return query.length ? `?${query.join('&')}` : '';
}

export const publicListingApi = {
  async similar(room: Listing): Promise<Listing[]> {
    const area = room.wardCommune.trim();
    if (!area || !room.provinceCity.trim()) return [];
    const query = queryString({ ...EMPTY_FILTERS, area });
    const rows = await request<PublicListingResponse[]>(`/listings${query}`);
    const normalize = (name: string) => name.trim().normalize('NFC').toLocaleLowerCase('vi');
    const province = normalize(room.provinceCity);
    const ward = normalize(area);
    const unique = new Map<string, PublicListingResponse>();
    for (const item of rows) {
      if (item.status === 'PUBLISHED' && item.id !== room.id &&
          normalize(item.provinceCity) === province && normalize(item.wardCommune) === ward) {
        unique.set(item.id, item);
      }
    }
    const difference = (item: PublicListingResponse) => Math.abs(item.monthlyRent - room.monthlyRent);
    return [...unique.values()].sort((a, b) => difference(a) - difference(b) || a.id.localeCompare(b.id))
      .slice(0, 3).map(toListing);
  },

  async list(filters: ListingFilters): Promise<Listing[]> {
    const response = await request<PublicListingResponse[]>(`/listings${queryString(filters)}`);
    return response.map(toListing);
  },

  async detail(id: string): Promise<Listing> {
    const response = await request<PublicListingResponse>(`/listings/${encodeURIComponent(id)}`);
    return toListing(response);
  },
};
