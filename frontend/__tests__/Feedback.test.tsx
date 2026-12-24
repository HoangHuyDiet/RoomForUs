import React from 'react';
import { Text, TextInput } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { ApiError, request } from '../src/api/client';
import { ListingFeedback } from '../src/feedback/ListingFeedback';
import { Incidents, TenantRentals } from '../src/feedback/TenantRentals';
import { OwnerVerificationScreen } from '../src/auth/OwnerVerificationScreen';

jest.mock('../src/api/client', () => ({ ...jest.requireActual('../src/api/client'), request: jest.fn() }));
const api = jest.mocked(request);
const session = { token: 'tenant', onBack: jest.fn(), onExpired: jest.fn() };
const contract = { id: 'c', title: 'Studio', active: true, reviewed: false, startsOn: '2026-12-12' };
const incident = { id: 'i', description: 'Rò nước', status: 'NEW', createdAt: '2026-12-15T00:00:00Z' };
let view: Renderer.ReactTestRenderer;

beforeEach(() => { api.mockReset(); jest.clearAllMocks(); });
afterEach(async () => { await act(async () => view.unmount()); });

async function render(node: React.ReactElement) {
  await act(async () => { view = Renderer.create(node); });
}
function button(label: string) {
  return view.root.findAll(node => node.props.accessibilityLabel === label && !!node.props.onPress)[0];
}
async function tap(label: string) {
  await act(async () => { button(label).props.onPress(); });
}
async function type(value: string) {
  await act(async () => { view.root.findByType(TextInput).props.onChangeText(value); });
}
function texts() {
  return view.root.findAllByType(Text).map(t => t.props.children).flat().join(' ');
}

it('lets a former tenant submit both scores once and keeps the draft after a failure', async () => {
  api.mockResolvedValueOnce([{ ...contract, active: false }]).mockRejectedValueOnce(new Error('Mất mạng'))
    .mockResolvedValueOnce({});
  await render(<TenantRentals {...session} />);
  expect(button('Báo và xem sự cố')).toBeUndefined();
  await tap('Đánh giá phòng và chủ nhà');
  await tap('Phòng 4 sao');
  expect(button('Gửi đánh giá').props.disabled).toBe(true);
  await tap('Chủ nhà 5 sao');
  await type('An ninh tốt');
  await tap('Gửi đánh giá');
  expect(texts()).toContain('Mất mạng');
  expect(view.root.findByType(TextInput).props.value).toBe('An ninh tốt');
  await tap('Gửi đánh giá');
  expect(api).toHaveBeenLastCalledWith('/rental-contracts/c/reviews', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ roomRating: 4, ownerRating: 5, comment: 'An ninh tốt' }),
  }));
  expect(texts()).toContain('Đã đánh giá');
  expect(button('Gửi đánh giá')).toBeUndefined();
});

it('submits incidents only as an active tenant and reloads the owner response', async () => {
  api.mockResolvedValueOnce([contract]).mockResolvedValueOnce([]).mockResolvedValueOnce(incident)
    .mockResolvedValueOnce([{ ...incident, status: 'RESOLVED' }]);
  await render(<TenantRentals {...session} />);
  await tap('Báo và xem sự cố');
  expect(button('Gửi sự cố').props.disabled).toBe(true);
  await type('Rò nước');
  await tap('Gửi sự cố');
  expect(api).toHaveBeenLastCalledWith('/rental-contracts/c/incidents',
    expect.objectContaining({ method: 'POST', body: '{"description":"Rò nước"}' }));
  expect(texts()).toContain('Mới');
  expect(button('Bắt đầu xử lý')).toBeUndefined();
  await tap('Tải lại');
  expect(texts()).toContain('Đã xử lý');
});

it('offers the next incident step to the owner', async () => {
  api.mockResolvedValueOnce([incident]).mockResolvedValueOnce({ ...incident, status: 'IN_PROGRESS' })
    .mockResolvedValueOnce({ ...incident, status: 'RESOLVED' });
  await render(<Incidents {...session} contract="c" active owner title="Studio" />);
  expect(button('Gửi sự cố')).toBeUndefined();
  expect(button('Xác nhận đã xử lý')).toBeUndefined();
  await tap('Bắt đầu xử lý');
  expect(texts()).toContain('Đang xử lý');
  await tap('Xác nhận đã xử lý');
  expect(api).toHaveBeenLastCalledWith('/rental-contracts/c/incidents/i',
    expect.objectContaining({ method: 'PATCH', body: '{"status":"RESOLVED"}' }));
  expect(texts()).toContain('Đã xử lý');
});

it('reads public reviews and routes guests to sign in before reporting', async () => {
  const login = jest.fn();
  api.mockResolvedValueOnce([{ roomRating: 4, ownerRating: 5, comment: 'Đẹp', createdAt: incident.createdAt }]);
  await render(<ListingFeedback {...session} token={null} listing="l" onSignIn={login} />);
  await tap('Xem đánh giá từ người thuê');
  expect(texts()).toContain('Đẹp');
  await tap('Báo cáo tin đăng');
  expect(login).toHaveBeenCalled();
  expect(api).toHaveBeenCalledTimes(1);
});

it('sends a reason to the selected listing and prevents duplicate taps', async () => {
  api.mockResolvedValueOnce({ status: 'PENDING' });
  await render(<ListingFeedback {...session} listing="l" onSignIn={jest.fn()} />);
  await tap('Báo cáo tin đăng');
  await tap('Lý do khác');
  expect(button('Gửi báo cáo').props.disabled).toBe(true);
  await type('Sai số nhà');
  const submit = button('Gửi báo cáo').props.onPress;
  await act(async () => { submit(); submit(); });
  expect(api).toHaveBeenCalledTimes(1);
  expect(api).toHaveBeenCalledWith('/listings/l/reports', expect.objectContaining({
    method: 'POST', body: '{"reason":"OTHER","description":"Sai số nhà"}',
    headers: expect.objectContaining({ Authorization: 'Bearer tenant' }),
  }));
  expect(texts()).toContain('Chờ xử lý');
});

it('opens the queue for the reviewer and removes a decided report', async () => {
  api.mockResolvedValueOnce({ reviewer: true }).mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ ...incident, title: 'Room', listingId: 'l', reason: 'SCAM' }])
    .mockResolvedValueOnce({ status: 'DISMISSED' });
  await render(<OwnerVerificationScreen {...session} />);
  await tap('Duyệt báo cáo tin');
  expect(texts()).toContain('Nghi lừa đảo');
  await tap('Bác báo cáo');
  expect(api).toHaveBeenLastCalledWith('/listing-reports/i',
    expect.objectContaining({ method: 'PATCH', body: '{"status":"DISMISSED"}' }));
  expect(texts()).toContain('Không có báo cáo chờ xử lý');
});

it('hides the moderation queue for a verified owner', async () => {
  api.mockResolvedValueOnce({ reviewer: false, status: 'VERIFIED' });
  await render(<OwnerVerificationScreen {...session} />);
  expect(button('Duyệt báo cáo tin')).toBeUndefined();
  expect(api).toHaveBeenCalledTimes(1);
});

it('ignores expired responses after the session changes', async () => {
  let rejectRequest!: (error: Error) => void;
  api.mockReturnValueOnce(new Promise((_, reject) => { rejectRequest = reject; }))
    .mockResolvedValueOnce([]);
  await render(<TenantRentals key="a" {...session} />);
  await act(async () => { view.update(<TenantRentals key="b" {...session} token="new" />); });
  await act(async () => { rejectRequest(new ApiError('Expired', 401)); });
  expect(session.onExpired).not.toHaveBeenCalled();
  expect(texts()).toContain('Bạn chưa có hợp đồng');
});
