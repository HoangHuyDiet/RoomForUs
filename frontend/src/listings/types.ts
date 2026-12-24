export type ListingSummary = {
  id: string;
  title: string;
  provinceCity: string;
  wardCommune: string;
  monthlyRent: number;
  areaM2: number;
  maxOccupants: number;
  roommateWanted?: boolean;
  availableSpots?: number | null;
  photoUrls: string[];
};

export type Listing = ListingSummary & {
  ownerVerified?: boolean;
  description: string;
  streetAddress: string;
  latitude?: number | null;
  longitude?: number | null;
  furnished: boolean;
  petsAllowed: boolean;
};

export type ListingFilters = {
  q: string;
  roommateOnly: boolean;
  area: string;
  minPrice: string;
  maxPrice: string;
  occupants: number | null;
  petsAllowed: boolean | null;
};

export const EMPTY_FILTERS: ListingFilters = {
  q: '',
  roommateOnly: false,
  area: '',
  minPrice: '',
  maxPrice: '',
  occupants: null,
  petsAllowed: null,
};

export function parsePrice(value: string): number | undefined {
  const digits = value.replace(/\D/g, '');
  return digits ? Number(digits) : undefined;
}

export function formatPriceInput(value: string): string {
  const amount = parsePrice(value);
  return amount ? amount.toLocaleString('vi-VN') : '';
}

export function filterListings(listings: Listing[], filters: ListingFilters) {
  const keyword = filters.q.trim().toLocaleLowerCase('vi');
  const area = filters.area.trim().toLocaleLowerCase('vi');
  const minimum = parsePrice(filters.minPrice);
  const maximum = parsePrice(filters.maxPrice);

  return listings.filter(listing => {
    const address = [listing.provinceCity, listing.wardCommune, listing.streetAddress]
      .map(part => part.toLocaleLowerCase('vi'));
    return (
      (!keyword || listing.title.toLocaleLowerCase('vi').includes(keyword) ||
        address.some(part => part.includes(keyword))) &&
      (!area || address.some(part => part.includes(area))) &&
      (!filters.roommateOnly || (listing.roommateWanted &&
        (listing.availableSpots ?? 0) >= (filters.occupants ?? 1))) &&
      (minimum === undefined || listing.monthlyRent >= minimum) &&
      (maximum === undefined || listing.monthlyRent <= maximum) &&
      (filters.occupants === null || listing.maxOccupants >= filters.occupants) &&
      (filters.petsAllowed === null || listing.petsAllowed === filters.petsAllowed)
    );
  });
}
