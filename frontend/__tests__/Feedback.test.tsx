import React from 'react';
import { Text, TextInput } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { ApiError, request } from '../src/api/client';
import { ListingFeedback, ReportQueue } from '../src/feedback/ListingFeedback';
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

it('keeps the submitted review when an earlier refresh returns reviewed=false', async () => {
  let finish!: (rows: (typeof contract)[]) => void;
  api.mockResolvedValueOnce([contract])
    .mockReturnValueOnce(new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce({});
  await render(<TenantRentals {...session} />);
  await tap('Đánh giá phòng và chủ nhà');
  await tap('Phòng 4 sao');
  await tap('Chủ nhà 5 sao');
  await tap('Tải lại');
  await tap('Gửi đánh giá');
  expect(texts()).toContain('Đã đánh giá');
  await act(async () => { finish([{ ...contract, active: false }]); });
  expect(texts()).toContain('Đã kết thúc');
  expect(texts()).toContain('Đã đánh giá');
  expect(button('Đánh giá phòng và chủ nhà')).toBeUndefined();
});

it('fetches report 51 when the first batch of 50 has been decided', async () => {
  const reports = Array.from({ length: 51 }, (_, i) => ({
    ...incident, id: String(i + 1), title: 'Tin ' + (i + 1), listingId: 'l', reason: 'SCAM',
  }));
  api.mockResolvedValueOnce(reports.slice(0, 50));
  for (let i = 0; i < 50; i++) api.mockResolvedValueOnce({ status: 'RESOLVED' });
  api.mockResolvedValueOnce(reports.slice(50));
  await render(<ReportQueue {...session} />);
  expect(texts()).not.toContain('Tin 51');
  for (let i = 0; i < 50; i++) await tap('Đánh dấu đã xử lý');
  expect(api).toHaveBeenCalledTimes(52);
  expect(api).toHaveBeenLastCalledWith('/listing-reports', expect.objectContaining({ method: 'GET' }));
  expect(texts()).toContain('Tin 51');
  expect(texts()).not.toContain('Không có báo cáo chờ xử lý');
}, 20000);

it('allows retry after the next batch fails without claiming the queue is empty', async () => {
  api.mockResolvedValueOnce([{ ...incident, title: 'Room', listingId: 'l', reason: 'SCAM' }])
    .mockResolvedValueOnce({ status: 'DISMISSED' })
    .mockRejectedValueOnce(new Error('Mất mạng'))
    .mockResolvedValueOnce([]);
  await render(<ReportQueue {...session} />);
  await tap('Bác báo cáo');
  expect(texts()).toContain('Mất mạng');
  expect(texts()).not.toContain('Không có báo cáo chờ xử lý');
  expect(button('Bác báo cáo')).toBeUndefined();
  await tap('Tải lại');
  expect(texts()).toContain('Không có báo cáo chờ xử lý');
});

it('removes a decided report from the queue and checks the next batch', async () => {
  api.mockResolvedValueOnce([{ ...incident, title: 'Room', listingId: 'l', reason: 'SCAM' }])
    .mockResolvedValueOnce({ status: 'DISMISSED' }).mockResolvedValueOnce([]);
  await render(<ReportQueue {...session} />);
  expect(texts()).toContain('Nghi lừa đảo');
  await tap('Bác báo cáo');
  expect(api).toHaveBeenCalledWith('/listing-reports/i',
    expect.objectContaining({ method: 'PATCH', body: '{"status":"DISMISSED"}' }));
  expect(texts()).toContain('Không có báo cáo chờ xử lý');
});

it('reloads the owner verification decision from Admin Web without loading moderation data', async () => {
  api.mockResolvedValueOnce({ status: 'PENDING', reviewer: false })
    .mockResolvedValueOnce({ status: 'VERIFIED', reviewer: false });
  await render(<OwnerVerificationScreen {...session} />);
  expect(texts()).toContain('Đang chờ admin duyệt');
  await tap('Tải lại trạng thái');
  expect(texts()).toContain('Đã xác minh');
  expect(button('Duyệt báo cáo tin')).toBeUndefined();
  expect(api.mock.calls.map(([path]) => path)).toEqual([
    '/me/owner-verification', '/me/owner-verification',
  ]);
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
