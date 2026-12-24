export type ListingSummary = {
  id: string;
  title: string;
  provinceCity: string;
  wardCommune: string;
  monthlyRent: number;
  areaM2: number;
  maxOccupants: number;
  photoUrls: string[];
};

export type Listing = ListingSummary & {
  description: string;
  streetAddress: string;
  latitude?: number | null;
  longitude?: number | null;
  furnished: boolean;
  petsAllowed: boolean;
  roommateWanted?: boolean;
  availableSpots?: number | null;
};

export type ListingFilters = {
  area: string;
  minPrice: string;
  maxPrice: string;
  occupants: number | null;
  petsAllowed: boolean | null;
};

export const EMPTY_FILTERS: ListingFilters = {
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
  const area = filters.area.trim().toLocaleLowerCase('vi');
  const minimum = parsePrice(filters.minPrice);
  const maximum = parsePrice(filters.maxPrice);

  return listings.filter(listing => {
    const address = `${listing.provinceCity} ${listing.wardCommune} ${listing.streetAddress}`
      .toLocaleLowerCase('vi');
    return (
      (!area || address.includes(area)) &&
      (minimum === undefined || listing.monthlyRent >= minimum) &&
      (maximum === undefined || listing.monthlyRent <= maximum) &&
      (filters.occupants === null || listing.maxOccupants >= filters.occupants) &&
      (filters.petsAllowed === null || listing.petsAllowed === filters.petsAllowed)
    );
  });
}
