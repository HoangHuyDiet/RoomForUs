import { request } from '../src/api/client';
import { publicListingApi } from '../src/listings/publicApi';
import { EMPTY_FILTERS, filterListings } from '../src/listings/types';

jest.mock('../src/api/client', () => ({ request: jest.fn() }));

test('encodes the independent keyword, area and filters and maps vacancy data on both endpoints', async () => {
  const row = {
    id: 'test-id', title: 'Studio & ban công', provinceCity: 'Hà Nội', wardCommune: 'Hà Đông',
    streetAddress: 'Trần Phú', maxOccupants: 4, monthlyRent: 2800000, petsAllowed: true,
    status: 'PUBLISHED', ownerVerified: true, roommateWanted: true, availableSpots: 1, photos: [],
  };
  jest.mocked(request).mockResolvedValueOnce([row]).mockResolvedValueOnce(row);
  const filters = {
    ...EMPTY_FILTERS, q: ' Studio & ', area: 'Hà Đông', maxPrice: '3.000.000',
    occupants: 1, petsAllowed: true, roommateOnly: true,
  };
  const rooms = await publicListingApi.list(filters);
  expect(request).toHaveBeenCalledWith(
    '/listings?q=Studio%20%26&roommateOnly=true&area=H%C3%A0%20%C4%90%C3%B4ng&maxPrice=3000000&occupants=1&petsAllowed=true',
  );
  expect(rooms[0]).toMatchObject({ ownerVerified: true, roommateWanted: true, availableSpots: 1 });
  expect(await publicListingApi.detail(row.id)).toEqual(rooms[0]);
  expect(filterListings(rooms, filters)).toEqual(rooms);
  expect(filterListings(rooms, { ...filters, q: 'trần phú' })).toEqual(rooms);
  expect(filterListings(rooms, { ...filters, occupants: 2 })).toEqual([]);
  expect(filterListings(rooms, { ...filters, area: 'Studio' })).toEqual([]);
  expect(filterListings([{ ...rooms[0], availableSpots: 0 }], { ...filters, occupants: null })).toEqual([]);
  expect(filterListings([{ ...rooms[0], roommateWanted: false }], filters)).toEqual([]);
});
