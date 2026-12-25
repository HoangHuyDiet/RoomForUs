import { request } from '../src/api/client';
import { publicListingApi } from '../src/listings/publicApi';
import { SAMPLE_LISTINGS } from '../src/listings/sampleListings';

jest.mock('../src/api/client', () => ({ request: jest.fn() }));

it('ranks three distinct published alternatives from the exact ward and province', async () => {
  const source = { ...SAMPLE_LISTINGS[0], id: 'source', provinceCity: 'Hà Nội', wardCommune: 'Hà Đông',
    status: 'PUBLISHED', monthlyRent: 3000000 };
  const row = (id: string, change: number) => ({ ...source, id, monthlyRent: source.monthlyRent + change });
  jest.mocked(request).mockResolvedValueOnce([
    source, { ...row('draft', 0), status: 'DRAFT' }, { ...row('closed', 0), status: 'CLOSED' },
    { ...row('other', 0), provinceCity: 'TP.HCM' }, { ...row('wrong', 0), wardCommune: 'Hà Đông 2' },
    row('far', 800000), row('third', -200000), row('second', 100000), row('second', 100000),
    { ...row('nearest', -50000), wardCommune: ' HÀ ĐÔNG ' },
  ]);
  const items = await publicListingApi.similar(source);
  expect(request).toHaveBeenCalledWith('/listings?area=' + encodeURIComponent('Hà Đông'));
  expect(items.map(item => item.id)).toEqual(['nearest', 'second', 'third']);
});
