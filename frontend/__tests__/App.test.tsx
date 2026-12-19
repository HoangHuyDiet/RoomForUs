import React from 'react';
import { Image, Text, TextInput } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { launchImageLibrary } from 'react-native-image-picker';
import AuthScreen from '../src/auth/AuthScreen';

jest.mock('react-native-image-picker', () => ({
  launchImageLibrary: jest.fn(),
}));

const fetchMock = jest.fn();
const originalFetch = globalThis.fetch;
const user = {
  id: '018fe111-2222-7333-8444-555555555555',
  fullName: 'Anna',
  email: 'anna@example.test',
};
let view: ReactTestRenderer.ReactTestRenderer;

function response(data: unknown, message = '', status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => ({ message, data }),
  };
}

function field(label: string) {
  return view.root
    .findAllByType(TextInput)
    .find(input => input.props.accessibilityLabel === label)!;
}

function button(label: string) {
  return view.root.findAll(
    item =>
      item.props.accessibilityLabel === label &&
      typeof item.props.onPress === 'function',
  )[0]!;
}

function texts() {
  return view.root.findAllByType(Text).map(item => item.props.children);
}

beforeEach(async () => {
  fetchMock.mockReset();
  globalThis.fetch = fetchMock;
  await ReactTestRenderer.act(() => {
    view = ReactTestRenderer.create(<AuthScreen />);
  });
});

afterEach(async () => {
  await ReactTestRenderer.act(() => view.unmount());
  globalThis.fetch = originalFetch;
});

test('registers and returns to sign-in without resending the password', async () => {
  fetchMock.mockResolvedValueOnce(response(user, '', 201));
  await ReactTestRenderer.act(() => button('Đăng ký ngay').props.onPress());
  await ReactTestRenderer.act(() => {
    field('Họ và tên').props.onChangeText(' Anna ');
    field('Email').props.onChangeText(' anna@example.test ');
    field('Mật khẩu').props.onChangeText('test-password');
    field('Nhập lại mật khẩu').props.onChangeText('test-password');
  });
  await ReactTestRenderer.act(async () => button('Đăng ký').props.onPress());

  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toMatch(/\/api\/v1\/auth\/register$/);
  expect(JSON.parse(options.body)).toEqual({
    fullName: 'Anna',
    email: 'anna@example.test',
    password: 'test-password',
  });
  expect(button('Đăng nhập')).toBeDefined();
  expect(field('Mật khẩu').props.value).toBe('');
});

test('logs in and retrieves the protected profile with the Bearer token', async () => {
  fetchMock
    .mockResolvedValueOnce(response({ accessToken: 'test-token' }))
    .mockResolvedValueOnce(response(user));
  await ReactTestRenderer.act(() => {
    field('Email').props.onChangeText('anna@example.test');
    field('Mật khẩu').props.onChangeText('test-password');
  });
  await ReactTestRenderer.act(async () => button('Đăng nhập').props.onPress());

  expect(fetchMock).toHaveBeenNthCalledWith(
    2,
    expect.stringMatching(/\/api\/v1\/auth\/me$/),
    expect.objectContaining({
      headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
    }),
  );
  expect(texts()).toContain('Anna');
  await ReactTestRenderer.act(() => button('Đăng xuất').props.onPress());
  expect(button('Đăng nhập')).toBeDefined();
});

test('keeps sign-in visible and displays an invalid credentials response', async () => {
  fetchMock.mockResolvedValueOnce(
    response(null, 'Email hoặc mật khẩu chưa đúng.', 401),
  );
  await ReactTestRenderer.act(() => {
    field('Email').props.onChangeText('anna@example.test');
    field('Mật khẩu').props.onChangeText('wrong-password');
  });
  await ReactTestRenderer.act(async () => button('Đăng nhập').props.onPress());

  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(texts()).toContain('Email hoặc mật khẩu chưa đúng.');
  expect(button('Đăng nhập')).toBeDefined();
});

test('loads a published listing and submits a viewing request', async () => {
  const listing = {
    id: 'listing-view',
    ownerId: 'owner-view',
    title: 'Phòng view',
    description: 'Gần công viên',
    provinceCity: 'Hà Nội',
    wardCommune: 'Cầu Giấy',
    streetAddress: '8 Đường B',
    monthlyRent: 3000000,
    areaM2: 25,
    maxOccupants: 2,
    furnished: true,
    petsAllowed: false,
    status: 'PUBLISHED',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    photos: [],
  };
  const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const date = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, '0')}-${String(future.getDate()).padStart(2, '0')}`;
  const time = `${String(future.getHours()).padStart(2, '0')}:${String(future.getMinutes()).padStart(2, '0')}`;
  fetchMock
    .mockResolvedValueOnce(response({ accessToken: 'test-token' }))
    .mockResolvedValueOnce(response(user))
    .mockResolvedValueOnce(response(listing))
    .mockResolvedValueOnce(response({
      id: 'request-view',
      listingId: listing.id,
      requesterId: user.id,
      preferredAt: future.toISOString(),
      occupantCount: 2,
      hasPets: false,
      note: 'Xem buổi chiều',
      status: 'PENDING',
      createdAt: future.toISOString(),
    }, '', 201));

  await ReactTestRenderer.act(() => {
    field('Email').props.onChangeText('anna@example.test');
    field('Mật khẩu').props.onChangeText('test-password');
  });
  await ReactTestRenderer.act(async () => button('Đăng nhập').props.onPress());
  await ReactTestRenderer.act(() => button('Yêu cầu xem phòng').props.onPress());
  await ReactTestRenderer.act(() => {
    field('Mã tin công khai').props.onChangeText(listing.id);
  });
  await ReactTestRenderer.act(async () => button('Tải tin công khai').props.onPress());
  expect(texts()).toContain('Phòng view');

  await ReactTestRenderer.act(() => {
    field('Ngày xem').props.onChangeText(date);
    field('Giờ xem').props.onChangeText(time);
    field('Số người ở').props.onChangeText('2');
    field('Ghi chú').props.onChangeText('Xem buổi chiều');
  });
  await ReactTestRenderer.act(async () => button('Gửi yêu cầu xem').props.onPress());

  expect(fetchMock).toHaveBeenLastCalledWith(
    expect.stringMatching(/\/api\/v1\/listings\/listing-view\/viewing-requests$/),
    expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
    }),
  );
  expect(texts()).toContain('Yêu cầu đã được gửi với trạng thái PENDING.');

  await ReactTestRenderer.act(() => {
    field('Ngày xem').props.onChangeText('2020-01-01');
  });
  await ReactTestRenderer.act(async () => button('Gửi yêu cầu xem').props.onPress());
  expect(texts()).toContain('Thời gian xem phòng phải ở trong tương lai.');
  expect(texts()).not.toContain('Yêu cầu đã được gửi với trạng thái PENDING.');
});

test('creates a draft from Tin của tôi and publishes it with the owner token', async () => {
  const selected = {
    assets: [
      { uri: 'file:///room.png', type: 'image/png', fileName: 'room.png' },
    ],
  };
  jest
    .mocked(launchImageLibrary)
    .mockResolvedValueOnce(selected)
    .mockResolvedValueOnce(selected);
  const imagePath =
    '/api/v1/listing-images/12345678-1234-4234-8234-123456789abc';
  const uploadedUrl = 'http://localhost:8080' + imagePath;
  const draft = {
    id: 'listing-a',
    title: 'Phòng sáng',
    wardCommune: 'Cầu Giấy',
    provinceCity: 'Hà Nội',
    monthlyRent: 2200000,
    photos: [{ imageUrl: uploadedUrl, sortOrder: 0 }],
    status: 'DRAFT',
  };
  fetchMock
    .mockResolvedValueOnce(response({ accessToken: 'test-token' }))
    .mockResolvedValueOnce(response(user))
    .mockResolvedValueOnce(response({ items: [], page: 0, totalPages: 0 }))
    .mockResolvedValueOnce(
      response(null, 'Vui lòng đăng nhập để tiếp tục.', 401),
    )
    .mockResolvedValueOnce(response(user))
    .mockResolvedValueOnce(response({ imageUrl: uploadedUrl }, '', 201))
    .mockResolvedValueOnce(response(draft, '', 201))
    .mockResolvedValueOnce(response({ items: [draft], page: 0, totalPages: 1 }))
    .mockResolvedValueOnce(response({ ...draft, status: 'PUBLISHED' }));

  await ReactTestRenderer.act(() => {
    field('Email').props.onChangeText('anna@example.test');
    field('Mật khẩu').props.onChangeText('test-password');
  });
  await ReactTestRenderer.act(async () => button('Đăng nhập').props.onPress());
  await ReactTestRenderer.act(async () =>
    button('Tin của tôi').props.onPress(),
  );
  await ReactTestRenderer.act(() => button('＋ Đăng tin mới').props.onPress());
  await ReactTestRenderer.act(() =>
    field('Tiêu đề tin').props.onChangeText('Phòng sáng'),
  );
  await ReactTestRenderer.act(async () =>
    button('Chọn ảnh từ bộ sưu tập').props.onPress(),
  );
  expect(texts()).toContain(
    'Máy chủ chưa cho phép thao tác này. Vui lòng thử lại sau.',
  );
  expect(field('Tiêu đề tin').props.value).toBe('Phòng sáng');
  await ReactTestRenderer.act(async () =>
    button('Chọn ảnh từ bộ sưu tập').props.onPress(),
  );
  expect(fetchMock).toHaveBeenNthCalledWith(
    6,
    expect.stringMatching(/\/listing-images$/),
    expect.objectContaining({ method: 'POST', body: expect.any(FormData) }),
  );
  const imageSource = { uri: 'http://127.0.0.1:8080' + imagePath };
  expect(view.root.findByType(Image).props.source).toEqual(imageSource);
  await ReactTestRenderer.act(() => {
    field('Tiêu đề tin').props.onChangeText('Phòng sáng');
    field('Mô tả phòng').props.onChangeText('Gần bến xe');
    field('Tỉnh / Thành phố').props.onChangeText('Hà Nội');
    field('Phường / Xã').props.onChangeText('Cầu Giấy');
    field('Số nhà và tên đường').props.onChangeText('2 Đường A');
    field('Giá thuê mỗi tháng (VND)').props.onChangeText('2200000');
    field('Diện tích (m²)').props.onChangeText('20,5');
    field('Số người ở tối đa').props.onChangeText('2');
  });
  await ReactTestRenderer.act(async () =>
    button('Lưu bản nháp').props.onPress(),
  );
  expect(texts()).toContain('Bản nháp');
  expect(JSON.parse(fetchMock.mock.calls[6][1].body)).toMatchObject({
    title: 'Phòng sáng',
    monthlyRent: 2200000,
    areaM2: 20.5,
    photos: [{ imageUrl: uploadedUrl, sortOrder: 0 }],
    maxOccupants: 2,
  });
  await ReactTestRenderer.act(async () =>
    button('Đăng công khai').props.onPress(),
  );
  expect(texts()).toContain('Đang công khai');
  expect(view.root.findByType(Image).props.source).toEqual(imageSource);
  await ReactTestRenderer.act(() =>
    view.root.findByType(Image).props.onError(),
  );
  expect(texts()).toContain('Không tải được ảnh phòng.');
  expect(fetchMock).toHaveBeenLastCalledWith(
    expect.stringMatching(/\/api\/v1\/listings\/listing-a\/status$/),
    expect.objectContaining({
      method: 'PATCH',
      headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
      body: JSON.stringify({ status: 'PUBLISHED' }),
    }),
  );
});
