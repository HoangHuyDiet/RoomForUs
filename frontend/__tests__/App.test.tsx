import React from 'react';
import { Image, Switch, Text, TextInput } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { launchImageLibrary } from 'react-native-image-picker';
import AuthScreen from '../src/auth/AuthScreen';
import { authSessionStorage } from '../src/auth/sessionStorage';
import ViewingRequestScreen from '../src/listings/ViewingRequestScreen';

jest.mock('react-native-image-picker', () => ({
  launchImageLibrary: jest.fn(),
}), { virtual: true });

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
  await authSessionStorage.clear();
  fetchMock.mockReset();
  globalThis.fetch = fetchMock;
  await ReactTestRenderer.act(async () => {
    view = ReactTestRenderer.create(<AuthScreen />);
  });
});

afterEach(async () => {
  await ReactTestRenderer.act(() => view.unmount());
  globalThis.fetch = originalFetch;
});

async function openStoredAccount() {
  await authSessionStorage.saveToken('session-A');
  await ReactTestRenderer.act(async () => {
    view.update(<AuthScreen key="restore" />);
  });
}

test.each(['network', 'server'])('keeps the token and retries after a %s error', async kind => {
  if (kind === 'network') fetchMock.mockRejectedValueOnce(new Error('offline'));
  else fetchMock.mockResolvedValueOnce(response(null, '', 503));
  fetchMock.mockResolvedValueOnce(response(user));
  await openStoredAccount();
  expect(await authSessionStorage.getToken()).toBe('session-A');
  await ReactTestRenderer.act(async () => { button('Thử lại').props.onPress(); });
  expect(texts()).toContain('Anna');
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test('clears a stored token when its own profile request returns 401', async () => {
  fetchMock.mockResolvedValueOnce(response(null, '', 401));
  await openStoredAccount();
  expect(await authSessionStorage.getToken()).toBeNull();
  expect(button('Đăng nhập')).toBeDefined();
});

test.each(['unmount', 'token change'])('ignores a stale restore 401 after %s', async reason => {
  let finish!: (result: ReturnType<typeof response>) => void;
  fetchMock.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  await openStoredAccount();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  if (reason === 'unmount') await ReactTestRenderer.act(() => view.unmount());
  else await authSessionStorage.saveToken('session-B');
  await ReactTestRenderer.act(async () => { finish(response(null, '', 401)); });
  expect(await authSessionStorage.getToken()).toBe(reason === 'unmount' ? 'session-A' : 'session-B');
});

test('keeps the new account when the previous profile responds after a switch', async () => {
  let finish!: (result: ReturnType<typeof response>) => void;
  fetchMock.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(response({ ...user, fullName: 'Bình' }));
  await authSessionStorage.saveToken('session-A');
  await ReactTestRenderer.act(async () => {
    view.update(<AuthScreen sessionToken="session-A" />);
  });
  await authSessionStorage.saveToken('session-B');
  await ReactTestRenderer.act(async () => {
    view.update(<AuthScreen sessionToken="session-B" />);
  });
  await ReactTestRenderer.act(async () => { finish(response(null, '', 401)); });
  expect(texts()).toContain('Bình');
  expect(await authSessionStorage.getToken()).toBe('session-B');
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
  await ReactTestRenderer.act(async () => { button('Đăng xuất').props.onPress(); });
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

async function openViewingFormWithListing(
  listing: Record<string, unknown>,
) {
  fetchMock
    .mockResolvedValueOnce(response({ accessToken: 'test-token' }))
    .mockResolvedValueOnce(response(user))
    .mockResolvedValueOnce(response(listing));

  await ReactTestRenderer.act(() => {
    field('Email').props.onChangeText('anna@example.test');
    field('Mật khẩu').props.onChangeText('test-password');
  });
  await ReactTestRenderer.act(async () => button('Đăng nhập').props.onPress());
  await ReactTestRenderer.act(() => button('Yêu cầu xem phòng').props.onPress());
  await ReactTestRenderer.act(() => {
    field('Mã tin công khai').props.onChangeText(String(listing.id));
  });
  await ReactTestRenderer.act(async () =>
    button('Tải tin công khai').props.onPress(),
  );
}

test('clears loaded listing when listing id input changes to prevent submitting the wrong room', async () => {
  await openViewingFormWithListing({
    id: 'listing-a',
    title: 'Phòng A',
    provinceCity: 'Hà Nội',
    wardCommune: 'Cầu Giấy',
    maxOccupants: 2,
    petsAllowed: false,
    status: 'PUBLISHED',
  });
  expect(texts()).toContain('Phòng A');
  expect(button('Gửi yêu cầu xem')).toBeDefined();

  await ReactTestRenderer.act(() => {
    field('Mã tin công khai').props.onChangeText('listing-b');
  });
  expect(texts()).not.toContain('Phòng A');
  expect(button('Gửi yêu cầu xem')).toBeUndefined();
});

test('submits directly when initialListing is provided without UUID input', async () => {
  const initialListing = {
    id: 'listing-direct',
    title: 'Phòng mở từ chi tiết',
    provinceCity: 'Hà Nội',
    wardCommune: 'Đống Đa',
    maxOccupants: 3,
    petsAllowed: true,
  };
  const future = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
  const date = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, '0')}-${String(future.getDate()).padStart(2, '0')}`;
  const time = `${String(future.getHours()).padStart(2, '0')}:${String(future.getMinutes()).padStart(2, '0')}`;
  fetchMock.mockResolvedValueOnce(
    response(
      {
        id: 'request-direct',
        listingId: initialListing.id,
        requesterId: user.id,
        preferredAt: future.toISOString(),
        occupantCount: 1,
        hasPets: false,
        note: '',
        status: 'PENDING',
        createdAt: future.toISOString(),
      },
      '',
      201,
    ),
  );

  let directView!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(() => {
    directView = ReactTestRenderer.create(
      <ViewingRequestScreen
        token="direct-token"
        initialListing={initialListing}
        onBack={jest.fn()}
        onExpired={jest.fn()}
      />,
    );
  });
  try {
    const inputs = directView.root.findAllByType(TextInput);
    expect(
      inputs.find(item => item.props.accessibilityLabel === 'Mã tin công khai'),
    ).toBeUndefined();
    const submitBtn = directView.root.findAll(
      item =>
        item.props.accessibilityLabel === 'Gửi yêu cầu xem' &&
        typeof item.props.onPress === 'function',
    )[0]!;

    await ReactTestRenderer.act(() => {
      inputs
        .find(item => item.props.accessibilityLabel === 'Ngày xem')!
        .props.onChangeText(date);
      inputs
        .find(item => item.props.accessibilityLabel === 'Giờ xem')!
        .props.onChangeText(time);
    });
    await ReactTestRenderer.act(async () => submitBtn.props.onPress());

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringMatching(
        /\/api\/v1\/listings\/listing-direct\/viewing-requests$/,
      ),
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer direct-token',
        }),
      }),
    );
    expect(
      directView.root.findAllByType(Text).map(item => item.props.children),
    ).toContain('Yêu cầu đã được gửi với trạng thái PENDING.');
  } finally {
    await ReactTestRenderer.act(() => directView.unmount());
  }
});

test('rejects nonexistent calendar dates and invalid times without calling backend', async () => {
  await openViewingFormWithListing({
    id: 'listing-date',
    title: 'Phòng kiểm tra ngày',
    provinceCity: 'Hà Nội',
    wardCommune: 'Cầu Giấy',
    maxOccupants: 2,
    petsAllowed: true,
    status: 'PUBLISHED',
  });
  const callsAfterLoad = fetchMock.mock.calls.length;

  for (const [invalidDate, invalidTime] of [
    ['2027-02-30', '10:00'],
    ['2027-04-31', '10:00'],
    ['2027-05-10', '25:00'],
  ]) {
    await ReactTestRenderer.act(() => {
      field('Ngày xem').props.onChangeText(invalidDate);
      field('Giờ xem').props.onChangeText(invalidTime);
    });
    await ReactTestRenderer.act(async () =>
      button('Gửi yêu cầu xem').props.onPress(),
    );
    expect(texts()).toContain('Thời gian xem phòng không hợp lệ.');
    expect(fetchMock).toHaveBeenCalledTimes(callsAfterLoad);
  }
});

test('displays backend rejection reason when listing was closed before submit', async () => {
  const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const date = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, '0')}-${String(future.getDate()).padStart(2, '0')}`;
  const time = `${String(future.getHours()).padStart(2, '0')}:${String(future.getMinutes()).padStart(2, '0')}`;
  await openViewingFormWithListing({
    id: 'listing-closed-later',
    title: 'Phòng sắp đóng',
    provinceCity: 'Hà Nội',
    wardCommune: 'Cầu Giấy',
    maxOccupants: 2,
    petsAllowed: false,
    status: 'PUBLISHED',
  });
  fetchMock
    .mockResolvedValueOnce(
      response(
        {
          id: 'req-1',
          listingId: 'listing-closed-later',
          requesterId: user.id,
          preferredAt: future.toISOString(),
          occupantCount: 1,
          hasPets: false,
          note: '',
          status: 'PENDING',
          createdAt: future.toISOString(),
        },
        '',
        201,
      ),
    )
    .mockResolvedValueOnce(
      response(
        null,
        'Tin phòng này hiện không còn công khai để nhận yêu cầu xem.',
        400,
      ),
    );

  await ReactTestRenderer.act(() => {
    field('Ngày xem').props.onChangeText(date);
    field('Giờ xem').props.onChangeText(time);
  });
  await ReactTestRenderer.act(async () =>
    button('Gửi yêu cầu xem').props.onPress(),
  );
  expect(texts()).toContain('Yêu cầu đã được gửi với trạng thái PENDING.');

  await ReactTestRenderer.act(async () =>
    button('Gửi yêu cầu xem').props.onPress(),
  );
  expect(texts()).toContain(
    'Tin phòng này hiện không còn công khai để nhận yêu cầu xem.',
  );
  expect(texts()).not.toContain('Yêu cầu đã được gửi với trạng thái PENDING.');
});

test('displays backend rejection reason when pet policy changed before submit', async () => {
  const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const date = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, '0')}-${String(future.getDate()).padStart(2, '0')}`;
  const time = `${String(future.getHours()).padStart(2, '0')}:${String(future.getMinutes()).padStart(2, '0')}`;
  await openViewingFormWithListing({
    id: 'listing-pets-changed',
    title: 'Phòng vừa đổi chính sách thú cưng',
    provinceCity: 'Hà Nội',
    wardCommune: 'Cầu Giấy',
    maxOccupants: 2,
    petsAllowed: true,
    status: 'PUBLISHED',
  });
  fetchMock.mockResolvedValueOnce(
    response(null, 'Phòng này không cho phép mang theo thú cưng.', 400),
  );

  await ReactTestRenderer.act(() => {
    field('Ngày xem').props.onChangeText(date);
    field('Giờ xem').props.onChangeText(time);
    view.root.findByType(Switch).props.onValueChange(true);
  });
  await ReactTestRenderer.act(async () =>
    button('Gửi yêu cầu xem').props.onPress(),
  );
  expect(texts()).toContain('Phòng này không cho phép mang theo thú cưng.');
});

test('closes viewing request form and returns to sign-in when session expires with 401', async () => {
  const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const date = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, '0')}-${String(future.getDate()).padStart(2, '0')}`;
  const time = `${String(future.getHours()).padStart(2, '0')}:${String(future.getMinutes()).padStart(2, '0')}`;
  await openViewingFormWithListing({
    id: 'listing-expire',
    title: 'Phòng hết phiên',
    provinceCity: 'Hà Nội',
    wardCommune: 'Cầu Giấy',
    maxOccupants: 2,
    petsAllowed: false,
    status: 'PUBLISHED',
  });
  fetchMock.mockResolvedValueOnce(
    response(null, 'Vui lòng đăng nhập để tiếp tục.', 401),
  );

  await ReactTestRenderer.act(() => {
    field('Ngày xem').props.onChangeText(date);
    field('Giờ xem').props.onChangeText(time);
  });
  await ReactTestRenderer.act(async () =>
    button('Gửi yêu cầu xem').props.onPress(),
  );
  expect(button('Đăng nhập')).toBeDefined();
  expect(texts()).toContain(
    'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  );
});
