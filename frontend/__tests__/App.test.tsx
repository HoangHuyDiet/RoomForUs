import React from 'react';
import { Image, Text, TextInput } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { launchImageLibrary } from 'react-native-image-picker';
import AuthScreen from '../src/auth/AuthScreen';
import OwnerListingsScreen from '../src/listings/OwnerListingsScreen';
import { authSessionStorage } from '../src/auth/sessionStorage';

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

test('validates and saves the account phone number', async () => {
  fetchMock.mockResolvedValueOnce(response(user));
  await openStoredAccount();
  ReactTestRenderer.act(() => field('Số điện thoại').props.onChangeText('123'));
  ReactTestRenderer.act(() => button('Lưu số điện thoại').props.onPress());
  expect(fetchMock).toHaveBeenCalledTimes(1);
  ReactTestRenderer.act(() => field('Số điện thoại').props.onChangeText('+84912345678'));
  fetchMock.mockResolvedValueOnce(response({ ...user, phone: '+84912345678' }));
  await ReactTestRenderer.act(async () => button('Lưu số điện thoại').props.onPress());
  expect(fetchMock).toHaveBeenLastCalledWith(
    expect.stringMatching(/\/auth\/me\/phone$/),
    expect.objectContaining({
      method: 'PATCH',
      body: JSON.stringify({ phone: '+84912345678' }),
    }),
  );
  expect(field('Số điện thoại').props.value).toBe('+84912345678');
  expect(texts()).toContain('Đã lưu số điện thoại.');
});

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

test('notifies public search only after saving the new photo of a published listing', async () => {
  const onChange = jest.fn();
  const listing = {
    id: 'studio', title: 'Studio gần đại học', description: 'Có ban công',
    provinceCity: 'Hà Nội', wardCommune: 'Hà Đông', streetAddress: '22 Trần Phú',
    monthlyRent: 3500000, areaM2: 30, maxOccupants: 3, furnished: true,
    petsAllowed: true, status: 'PUBLISHED', photos: [],
  };
  const imageUrl = 'http://127.0.0.1:8080/api/v1/listing-images/12345678-1234-4234-8234-123456789abc';
  const updated = { ...listing, photos: [{ imageUrl, sortOrder: 0 }] };
  jest.mocked(launchImageLibrary).mockResolvedValueOnce({
    assets: [{ uri: 'file:///studio.png', type: 'image/png', fileName: 'studio.png' }],
  });
  fetchMock
    .mockResolvedValueOnce(response({ items: [listing], page: 0, totalPages: 1 }))
    .mockResolvedValueOnce(response({ imageUrl }, '', 201))
    .mockResolvedValueOnce(response(null, 'Lưu thất bại', 500))
    .mockResolvedValueOnce(response(updated))
    .mockResolvedValueOnce(response({ items: [updated], page: 0, totalPages: 1 }));

  await ReactTestRenderer.act(async () => {
    view.update(
      <OwnerListingsScreen
        token="owner"
        onBack={jest.fn()}
        onExpired={jest.fn()}
        onPublicListingsChanged={onChange}
      />,
    );
  });
  await ReactTestRenderer.act(() => button('Sửa tin').props.onPress());
  await ReactTestRenderer.act(async () => button('Chọn ảnh từ bộ sưu tập').props.onPress());
  expect(onChange).not.toHaveBeenCalled();
  await ReactTestRenderer.act(async () => button('Lưu thay đổi').props.onPress());
  expect(onChange).not.toHaveBeenCalled();
  await ReactTestRenderer.act(async () => button('Lưu thay đổi').props.onPress());
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(view.root.findByType(Image).props.source.uri).toBe(imageUrl);
});

const sourceListing = {
  id: 'source',
  title: 'Phòng nguồn',
  description: 'Gần công viên',
  provinceCity: 'Hà Nội',
  wardCommune: 'Cầu Giấy',
  streetAddress: '8 Đường A',
  monthlyRent: 2200000,
  areaM2: 20.5,
  maxOccupants: 2,
  furnished: true,
  petsAllowed: true,
  photos: [
    { imageUrl: 'https://example.test/second.jpg', sortOrder: 1 },
    { imageUrl: 'https://example.test/first.jpg', sortOrder: 0 },
  ],
};

async function openOwnerListings(status: string) {
  fetchMock
    .mockResolvedValueOnce(response(user))
    .mockResolvedValueOnce(
      response({
        items: [{ ...sourceListing, status }],
        page: 0,
        totalPages: 1,
      }),
    );
  await openStoredAccount();
  await ReactTestRenderer.act(async () =>
    button('Tin của tôi').props.onPress(),
  );
  ReactTestRenderer.act(() => button('Sao chép tin').props.onPress());
}

test.each(['DRAFT', 'PUBLISHED', 'CLOSED'])(
  'prefills a new form from a %s listing and discards it without saving',
  async status => {
    await openOwnerListings(status);
    expect(field('Tiêu đề tin').props.value).toBe(sourceListing.title);
    expect(field('Mô tả phòng').props.value).toBe(sourceListing.description);
    expect(field('Tỉnh / Thành phố').props.value).toBe(
      sourceListing.provinceCity,
    );
    expect(field('Phường / Xã').props.value).toBe(sourceListing.wardCommune);
    expect(field('Số nhà và tên đường').props.value).toBe(
      sourceListing.streetAddress,
    );
    expect(field('Giá thuê mỗi tháng (VND)').props.value).toBe('2200000');
    expect(field('Diện tích (m²)').props.value).toBe('20.5');
    expect(field('Số người ở tối đa').props.value).toBe('2');
    expect(
      view.root.findAllByType(Image).map(image => image.props.source.uri),
    ).toEqual([
      'https://example.test/first.jpg',
      'https://example.test/second.jpg',
    ]);
    const back = view.root.findAll(
      node =>
        typeof node.props.onPress === 'function' &&
        node
          .findAllByType(Text)
          .some(label => label.props.children === '‹ Quay lại'),
    )[0];
    ReactTestRenderer.act(() => back.props.onPress());
    expect(texts()).toContain('Tin của tôi');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  },
);

test('retains changes after a failed copy save and retries as a new draft', async () => {
  await openOwnerListings('CLOSED');
  ReactTestRenderer.act(() => {
    field('Tiêu đề tin').props.onChangeText('Phòng bản sao');
    field('Giá thuê mỗi tháng (VND)').props.onChangeText('2400000');
    button('Bỏ ảnh 1').props.onPress();
  });
  let resolveSave!: (result: ReturnType<typeof response>) => void;
  fetchMock.mockReturnValueOnce(
    new Promise(resolve => {
      resolveSave = resolve;
    }),
  );
  ReactTestRenderer.act(() => button('Lưu bản nháp').props.onPress());
  expect(button('Lưu bản nháp').props.disabled).toBe(true);
  await ReactTestRenderer.act(async () =>
    resolveSave(response(null, 'Không thể lưu bản nháp.', 400)),
  );
  expect(texts()).toContain('Không thể lưu bản nháp.');
  expect(field('Giá thuê mỗi tháng (VND)').props.value).toBe('2400000');
  const photos = [
    { imageUrl: 'https://example.test/second.jpg', sortOrder: 0 },
  ];
  const copy = {
    ...sourceListing,
    id: 'copy',
    title: 'Phòng bản sao',
    monthlyRent: 2400000,
    photos,
    status: 'DRAFT',
  };
  fetchMock
    .mockResolvedValueOnce(response(copy, '', 201))
    .mockResolvedValueOnce(
      response({
        items: [copy, { ...sourceListing, status: 'CLOSED' }],
        page: 0,
        totalPages: 1,
      }),
    );
  await ReactTestRenderer.act(async () =>
    button('Lưu bản nháp').props.onPress(),
  );
  const [url, options] = fetchMock.mock.calls[3];
  expect(url).toMatch(/\/api\/v1\/listings$/);
  expect(options.method).toBe('POST');
  expect(JSON.parse(options.body)).toEqual({
    title: copy.title,
    description: copy.description,
    provinceCity: copy.provinceCity,
    wardCommune: copy.wardCommune,
    streetAddress: copy.streetAddress,
    monthlyRent: copy.monthlyRent,
    areaM2: copy.areaM2,
    maxOccupants: copy.maxOccupants,
    furnished: true,
    petsAllowed: true,
    photos,
  });
  expect(texts()).toEqual(
    expect.arrayContaining([
      'Tin của tôi',
      'Bản nháp',
      'Phòng bản sao',
      'Đã đóng',
      'Phòng nguồn',
    ]),
  );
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
