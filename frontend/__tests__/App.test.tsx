import React from 'react';
import { Alert, Image, Switch, Text, TextInput } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { launchImageLibrary } from 'react-native-image-picker';
import AuthScreen from '../src/auth/AuthScreen';
import OwnerListingsScreen from '../src/listings/OwnerListingsScreen';
import { authSessionStorage } from '../src/auth/sessionStorage';
import ViewingRequestScreen from '../src/listings/ViewingRequestScreen';

jest.mock('react-native-image-picker', () => ({
  launchImageLibrary: jest.fn(),
}));

const fetchMock = jest.fn();
const originalFetch = globalThis.fetch;
const originalXHR = globalThis.XMLHttpRequest;

// Multipart uploads use XHR on Android. Keep the same scripted response order
// and request assertions as the JSON calls that surround each upload.
class UploadRequest {
  private method = '';
  private url = '';
  private headers: Record<string, string> = {};
  status = 0;
  responseText = '';
  onload?: () => void;

  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(key: string, value: string) {
    this.headers[key] = value;
  }
  async send(body: FormData) {
    const res = await fetchMock(this.url, { method: this.method, headers: this.headers, body });
    this.status = res.status;
    this.responseText = JSON.stringify(await res.json());
    this.onload?.();
  }
}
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
  globalThis.XMLHttpRequest = UploadRequest as unknown as typeof XMLHttpRequest;
  await ReactTestRenderer.act(async () => {
    view = ReactTestRenderer.create(<AuthScreen />);
  });
});

afterEach(async () => {
  await ReactTestRenderer.act(() => view.unmount());
  globalThis.fetch = originalFetch;
  globalThis.XMLHttpRequest = originalXHR;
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

test('allows switching to the sign-in screen from the failed account restore view', async () => {
  fetchMock.mockRejectedValueOnce(new Error('offline'));
  await openStoredAccount();
  expect(texts()).toContain('Chưa tải được tài khoản');
  await ReactTestRenderer.act(async () => { button('Đăng nhập').props.onPress(); });
  expect(await authSessionStorage.getToken()).toBeNull();
  expect(field('Email')).toBeDefined();
  expect(button('Đăng nhập')).toBeDefined();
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
  await ReactTestRenderer.act(() => button('Chuyển sang Đăng ký').props.onPress());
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
  latitude: 21.02,
  longitude: 105.8,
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
    latitude: copy.latitude,
    longitude: copy.longitude,
    monthlyRent: copy.monthlyRent,
    areaM2: copy.areaM2,
    maxOccupants: copy.maxOccupants,
    roommateWanted: false,
    availableSpots: null,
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

async function renderViewingForm(
  listing: {
    id: string;
    title: string;
    provinceCity: string;
    wardCommune: string;
    maxOccupants: number;
    petsAllowed: boolean;
  },
  callbacks: {
    onBack?: jest.Mock;
    onExpired?: jest.Mock;
    onOpenMyRequests?: jest.Mock;
    onOpenSentRequests?: jest.Mock;
  } = {},
) {
  const onBack = callbacks.onBack ?? jest.fn();
  const onExpired = callbacks.onExpired ?? jest.fn();
  let formView!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(() => {
    formView = ReactTestRenderer.create(
      <ViewingRequestScreen
        token="direct-token"
        listing={listing}
        onBack={onBack}
        onExpired={onExpired}
        onOpenMyRequests={callbacks.onOpenMyRequests}
        onOpenSentRequests={callbacks.onOpenSentRequests}
      />,
    );
  });
  return {
    formView,
    onBack,
    onExpired,
    input: (label: string) =>
      formView.root
        .findAllByType(TextInput)
        .find(item => item.props.accessibilityLabel === label),
    pressable: (label: string) =>
      formView.root.findAll(
        item =>
          item.props.accessibilityLabel === label &&
          typeof item.props.onPress === 'function',
      )[0],
    allTexts: () =>
      formView.root.findAllByType(Text).map(item => item.props.children),
  };
}

test('submits directly for a listing and locks re-submit on confirmation screen', async () => {
  const listing = {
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
        listingId: listing.id,
        requesterId: user.id,
        preferredAt: future.toISOString(),
        occupantCount: 2,
        hasPets: false,
        note: 'Xem buổi chiều',
        status: 'PENDING',
        createdAt: future.toISOString(),
      },
      '',
      201,
    ),
  );

  const { formView, onBack, input, pressable, allTexts } =
    await renderViewingForm(listing);
  try {
    expect(input('Mã tin công khai')).toBeUndefined();

    await ReactTestRenderer.act(() => {
      input('Ngày xem')!.props.onChangeText(date);
      input('Giờ xem')!.props.onChangeText(time);
      input('Số người ở')!.props.onChangeText('2');
      input('Ghi chú')!.props.onChangeText('Xem buổi chiều');
    });
    await ReactTestRenderer.act(async () =>
      pressable('Gửi yêu cầu xem')!.props.onPress(),
    );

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
    expect(allTexts()).toContain('Yêu cầu đã được gửi với trạng thái PENDING.');
    expect(pressable('Gửi yêu cầu xem')).toBeUndefined();

    await ReactTestRenderer.act(() =>
      pressable('Quay lại chi tiết phòng')!.props.onPress(),
    );
    expect(onBack).toHaveBeenCalledTimes(1);
  } finally {
    await ReactTestRenderer.act(() => formView.unmount());
  }
});

test('rejects past and nonexistent calendar dates without calling backend', async () => {
  const { formView, input, pressable, allTexts } = await renderViewingForm({
    id: 'listing-date',
    title: 'Phòng kiểm tra ngày',
    provinceCity: 'Hà Nội',
    wardCommune: 'Cầu Giấy',
    maxOccupants: 2,
    petsAllowed: true,
  });
  try {
    await ReactTestRenderer.act(() => {
      input('Ngày xem')!.props.onChangeText('2020-01-01');
      input('Giờ xem')!.props.onChangeText('10:00');
    });
    await ReactTestRenderer.act(async () =>
      pressable('Gửi yêu cầu xem')!.props.onPress(),
    );
    expect(allTexts()).toContain('Thời gian xem phòng phải ở trong tương lai.');
    expect(fetchMock).not.toHaveBeenCalled();

    for (const [invalidDate, invalidTime] of [
      ['2027-02-30', '10:00'],
      ['2027-04-31', '10:00'],
      ['2027-05-10', '25:00'],
    ]) {
      await ReactTestRenderer.act(() => {
        input('Ngày xem')!.props.onChangeText(invalidDate);
        input('Giờ xem')!.props.onChangeText(invalidTime);
      });
      await ReactTestRenderer.act(async () =>
        pressable('Gửi yêu cầu xem')!.props.onPress(),
      );
      expect(allTexts()).toContain('Thời gian xem phòng không hợp lệ.');
      expect(fetchMock).not.toHaveBeenCalled();
    }
  } finally {
    await ReactTestRenderer.act(() => formView.unmount());
  }
});

test('displays backend rejection reasons for closed listing, changed pet policy, duplicate, and calls onExpired on 401', async () => {
  const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const date = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, '0')}-${String(future.getDate()).padStart(2, '0')}`;
  const time = `${String(future.getHours()).padStart(2, '0')}:${String(future.getMinutes()).padStart(2, '0')}`;
  const { formView, onExpired, input, pressable, allTexts } =
    await renderViewingForm({
      id: 'listing-errors',
      title: 'Phòng kiểm tra lỗi backend',
      provinceCity: 'Hà Nội',
      wardCommune: 'Cầu Giấy',
      maxOccupants: 2,
      petsAllowed: true,
    });
  try {
    fetchMock
      .mockResolvedValueOnce(
        response(
          null,
          'Tin phòng này hiện không còn công khai để nhận yêu cầu xem.',
          400,
        ),
      )
      .mockResolvedValueOnce(
        response(null, 'Phòng này không cho phép mang theo thú cưng.', 400),
      )
      .mockResolvedValueOnce(
        response(
          null,
          'Bạn đã gửi yêu cầu đang chờ cho lịch xem này.',
          409,
        ),
      )
      .mockResolvedValueOnce(
        response(null, 'Vui lòng đăng nhập để tiếp tục.', 401),
      );

    await ReactTestRenderer.act(() => {
      input('Ngày xem')!.props.onChangeText(date);
      input('Giờ xem')!.props.onChangeText(time);
    });
    await ReactTestRenderer.act(async () =>
      pressable('Gửi yêu cầu xem')!.props.onPress(),
    );
    expect(allTexts()).toContain(
      'Tin phòng này hiện không còn công khai để nhận yêu cầu xem.',
    );

    await ReactTestRenderer.act(() => {
      formView.root.findByType(Switch).props.onValueChange(true);
    });
    await ReactTestRenderer.act(async () =>
      pressable('Gửi yêu cầu xem')!.props.onPress(),
    );
    expect(allTexts()).toContain(
      'Phòng này không cho phép mang theo thú cưng.',
    );

    await ReactTestRenderer.act(async () =>
      pressable('Gửi yêu cầu xem')!.props.onPress(),
    );
    expect(allTexts()).toContain(
      'Bạn đã gửi yêu cầu đang chờ cho lịch xem này.',
    );

    await ReactTestRenderer.act(async () =>
      pressable('Gửi yêu cầu xem')!.props.onPress(),
    );
    expect(onExpired).toHaveBeenCalledTimes(1);
  } finally {
    await ReactTestRenderer.act(() => formView.unmount());
  }
});

test('opens Yêu cầu đã gửi from Tài khoản, supports retry, views details, and cancels PENDING request', async () => {
  let confirmCancel: (() => void) | undefined;
  const alertSpy = jest
    .spyOn(Alert, 'alert')
    .mockImplementation((_title, _message, buttons) => {
      const handler = buttons?.[1]?.onPress;
      confirmCancel = handler ? () => handler() : undefined;
    });
  const pendingReq = {
    id: 'req-1',
    listingId: 'listing-1',
    listingTitle: 'Studio ban công rộng',
    listingStatus: 'PUBLISHED',
    requesterId: user.id,
    preferredAt: '2027-01-15T09:30:00Z',
    occupantCount: 2,
    hasPets: true,
    note: 'Xem buổi sáng',
    status: 'PENDING',
    createdAt: '2026-12-22T10:00:00Z',
    updatedAt: '2026-12-22T10:00:00Z',
  };
  let resolveCancel!: (value: unknown) => void;
  const pendingCancel = new Promise(resolve => {
    resolveCancel = resolve;
  });

  fetchMock
    .mockResolvedValueOnce(response({ accessToken: 'tenant-token' }))
    .mockResolvedValueOnce(response(user))
    .mockRejectedValueOnce(new Error('Không kết nối được máy chủ.'))
    .mockResolvedValueOnce(
      response({ items: [pendingReq], page: 0, totalPages: 1 }),
    )
    .mockReturnValueOnce(pendingCancel);

  try {
    await ReactTestRenderer.act(() => {
      field('Email').props.onChangeText('anna@example.test');
      field('Mật khẩu').props.onChangeText('test-password');
    });
    await ReactTestRenderer.act(async () => button('Đăng nhập').props.onPress());
    await ReactTestRenderer.act(async () =>
      button('Yêu cầu đã gửi').props.onPress(),
    );

    expect(texts()).toContain('Không kết nối được máy chủ. Vui lòng thử lại.');
    await ReactTestRenderer.act(async () => button('Thử lại').props.onPress());

    expect(texts()).toContain('Studio ban công rộng');
    expect(texts()).toContain('Đang chờ');

    await ReactTestRenderer.act(() =>
      button('Xem chi tiết yêu cầu Studio ban công rộng').props.onPress(),
    );
    expect(texts()).toContain('Chi tiết yêu cầu');
    expect(texts()).toContain('2 người');
    expect(texts()).toContain('Có');
    expect(texts()).toContain('Xem buổi sáng');

    ReactTestRenderer.act(() => button('Hủy yêu cầu').props.onPress());
    expect(confirmCancel).toBeDefined();

    ReactTestRenderer.act(() => {
      confirmCancel?.();
    });
    expect(button('Hủy yêu cầu').props.disabled).toBe(true);

    await ReactTestRenderer.act(async () => {
      resolveCancel(response({ ...pendingReq, status: 'CANCELLED' }));
      await pendingCancel;
    });

    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/api\/v1\/me\/viewing-requests\/req-1\/cancel$/),
      expect.objectContaining({
        method: 'PATCH',
        headers: expect.objectContaining({
          Authorization: 'Bearer tenant-token',
        }),
      }),
    );
    expect(texts()).toContain('Đã hủy');
    expect(button('Hủy yêu cầu')).toBeUndefined();

    await ReactTestRenderer.act(() =>
      button('Quay lại danh sách yêu cầu').props.onPress(),
    );
    expect(texts()).toContain('Studio ban công rộng');
    expect(texts()).toContain('Đã hủy');
  } finally {
    alertSpy.mockRestore();
  }
});

test('keeps status on network cancel error for retry and reloads latest status on 409 conflict', async () => {
  const alertSpy = jest
    .spyOn(Alert, 'alert')
    .mockImplementation((_title, _message, buttons) => {
      buttons?.[1]?.onPress?.();
    });
  const pendingReq = {
    id: 'req-conflict',
    listingId: 'listing-2',
    listingTitle: 'Phòng gần trường',
    listingStatus: 'PUBLISHED',
    requesterId: user.id,
    preferredAt: '2027-01-20T14:00:00Z',
    occupantCount: 1,
    hasPets: false,
    note: '',
    status: 'PENDING',
    createdAt: '2026-12-22T10:00:00Z',
    updatedAt: '2026-12-22T10:00:00Z',
  };

  fetchMock
    .mockResolvedValueOnce(response({ accessToken: 'tenant-token' }))
    .mockResolvedValueOnce(response(user))
    .mockResolvedValueOnce(
      response({ items: [pendingReq], page: 0, totalPages: 1 }),
    )
    .mockRejectedValueOnce(new Error('Mất kết nối mạng.'))
    .mockResolvedValueOnce(
      response(null, 'Chỉ có thể hủy yêu cầu đang chờ.', 409),
    )
    .mockResolvedValueOnce(
      response({
        items: [{ ...pendingReq, status: 'ACCEPTED' }],
        page: 0,
        totalPages: 1,
      }),
    );

  try {
    await ReactTestRenderer.act(() => {
      field('Email').props.onChangeText('anna@example.test');
      field('Mật khẩu').props.onChangeText('test-password');
    });
    await ReactTestRenderer.act(async () => button('Đăng nhập').props.onPress());
    await ReactTestRenderer.act(async () =>
      button('Yêu cầu đã gửi').props.onPress(),
    );
    await ReactTestRenderer.act(() =>
      button('Xem chi tiết yêu cầu Phòng gần trường').props.onPress(),
    );

    await ReactTestRenderer.act(async () =>
      button('Hủy yêu cầu').props.onPress(),
    );
    expect(texts()).toContain('Không kết nối được máy chủ. Vui lòng thử lại.');
    expect(texts()).toContain('Đang chờ');
    expect(button('Hủy yêu cầu')).toBeDefined();

    await ReactTestRenderer.act(async () =>
      button('Hủy yêu cầu').props.onPress(),
    );
    expect(texts()).toContain('Chỉ có thể hủy yêu cầu đang chờ.');
    expect(texts()).toContain('Đã chấp nhận');
    expect(button('Hủy yêu cầu')).toBeUndefined();
  } finally {
    alertSpy.mockRestore();
  }
});

test('shows Xem yêu cầu của tôi on viewing confirmation when onOpenMyRequests is provided', async () => {
  const listing = {
    id: 'listing-confirm-link',
    title: 'Phòng có nút xem yêu cầu',
    provinceCity: 'Hà Nội',
    wardCommune: 'Đống Đa',
    maxOccupants: 2,
    petsAllowed: true,
  };
  const future = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000);
  const date = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, '0')}-${String(future.getDate()).padStart(2, '0')}`;
  const time = `${String(future.getHours()).padStart(2, '0')}:${String(future.getMinutes()).padStart(2, '0')}`;
  const onOpenMyRequests = jest.fn();
  fetchMock.mockResolvedValueOnce(
    response(
      {
        id: 'request-confirm-link',
        listingId: listing.id,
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

  const { formView, input, pressable } = await renderViewingForm(listing, {
    onOpenMyRequests,
  });
  try {
    await ReactTestRenderer.act(() => {
      input('Ngày xem')!.props.onChangeText(date);
      input('Giờ xem')!.props.onChangeText(time);
    });
    await ReactTestRenderer.act(async () =>
      pressable('Gửi yêu cầu xem')!.props.onPress(),
    );
    await ReactTestRenderer.act(() =>
      pressable('Xem yêu cầu của tôi')!.props.onPress(),
    );
    expect(onOpenMyRequests).toHaveBeenCalledTimes(1);
  } finally {
    await ReactTestRenderer.act(() => formView.unmount());
  }
});

test('shows Yêu cầu đã gửi button on viewing confirmation when onOpenSentRequests is provided', async () => {
  const listing = {
    id: 'listing-confirm-sent',
    title: 'Phòng có nút yêu cầu đã gửi',
    provinceCity: 'Hà Nội',
    wardCommune: 'Đống Đa',
    maxOccupants: 2,
    petsAllowed: true,
  };
  const future = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000);
  const date = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, '0')}-${String(future.getDate()).padStart(2, '0')}`;
  const time = `${String(future.getHours()).padStart(2, '0')}:${String(future.getMinutes()).padStart(2, '0')}`;
  const onOpenSentRequests = jest.fn();
  fetchMock.mockResolvedValueOnce(
    response(
      {
        id: 'request-confirm-sent',
        listingId: listing.id,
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

  const { formView, input, pressable } = await renderViewingForm(listing, {
    onOpenSentRequests,
  });
  try {
    await ReactTestRenderer.act(() => {
      input('Ngày xem')!.props.onChangeText(date);
      input('Giờ xem')!.props.onChangeText(time);
    });
    await ReactTestRenderer.act(async () =>
      pressable('Gửi yêu cầu xem')!.props.onPress(),
    );
    await ReactTestRenderer.act(() =>
      pressable('Yêu cầu đã gửi')!.props.onPress(),
    );
    expect(onOpenSentRequests).toHaveBeenCalledTimes(1);
  } finally {
    await ReactTestRenderer.act(() => formView.unmount());
  }
});

test('retries the failed next page on Xem thêm and keeps a page-2 item open on detail after a 409 cancel reload', async () => {
  const alertSpy = jest
    .spyOn(Alert, 'alert')
    .mockImplementation((_title, _message, buttons) => {
      buttons?.[1]?.onPress?.();
    });
  const reqPage0 = {
    id: 'req-page-0',
    listingId: 'listing-p0',
    listingTitle: 'Phòng trang một',
    listingStatus: 'PUBLISHED',
    requesterId: user.id,
    preferredAt: '2027-01-15T09:00:00Z',
    occupantCount: 1,
    hasPets: false,
    note: '',
    status: 'PENDING',
    createdAt: '2026-12-22T10:00:00Z',
    updatedAt: '2026-12-22T10:00:00Z',
  };
  const reqPage1 = {
    ...reqPage0,
    id: 'req-page-1',
    listingId: 'listing-p1',
    listingTitle: 'Phòng trang hai',
  };

  fetchMock
    .mockResolvedValueOnce(response({ accessToken: 'tenant-token' }))
    .mockResolvedValueOnce(response(user))
    .mockResolvedValueOnce(
      response({ items: [reqPage0], page: 0, totalPages: 2 }),
    )
    .mockRejectedValueOnce(new Error('Offline on page 1'))
    .mockResolvedValueOnce(
      response({ items: [reqPage1], page: 1, totalPages: 2 }),
    )
    .mockResolvedValueOnce(
      response(null, 'Chỉ có thể hủy yêu cầu đang chờ.', 409),
    )
    .mockResolvedValueOnce(
      response({ items: [reqPage0], page: 0, totalPages: 2 }),
    )
    .mockResolvedValueOnce(
      response({
        items: [{ ...reqPage1, status: 'ACCEPTED' }],
        page: 1,
        totalPages: 2,
      }),
    );

  try {
    await ReactTestRenderer.act(() => {
      field('Email').props.onChangeText('anna@example.test');
      field('Mật khẩu').props.onChangeText('test-password');
    });
    await ReactTestRenderer.act(async () => button('Đăng nhập').props.onPress());
    await ReactTestRenderer.act(async () =>
      button('Yêu cầu đã gửi').props.onPress(),
    );

    await ReactTestRenderer.act(async () => button('Xem thêm').props.onPress());
    expect(texts()).toContain('Không kết nối được máy chủ. Vui lòng thử lại.');

    await ReactTestRenderer.act(async () => button('Thử lại').props.onPress());
    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/api\/v1\/me\/viewing-requests\?page=1$/),
      expect.anything(),
    );
    expect(texts()).toContain('Phòng trang hai');

    await ReactTestRenderer.act(() =>
      button('Xem chi tiết yêu cầu Phòng trang hai').props.onPress(),
    );
    await ReactTestRenderer.act(async () =>
      button('Hủy yêu cầu').props.onPress(),
    );

    expect(texts()).toContain('Chi tiết yêu cầu');
    expect(texts()).toContain('Phòng trang hai');
    expect(texts()).toContain('Chỉ có thể hủy yêu cầu đang chờ.');
    expect(texts()).toContain('Đã chấp nhận');
    expect(button('Hủy yêu cầu')).toBeUndefined();
  } finally {
    alertSpy.mockRestore();
  }
});

test('owner manages received viewing requests on published and closed listings', async () => {
  const alertSpy = jest
    .spyOn(Alert, 'alert')
    .mockImplementation((_title, _message, buttons) => {
      buttons?.[1]?.onPress?.();
    });
  const openListing = {
    id: 'listing-open',
    title: 'Phòng đang mở',
    wardCommune: 'Cầu Giấy',
    provinceCity: 'Hà Nội',
    monthlyRent: 2500000,
    areaM2: 22,
    maxOccupants: 2,
    furnished: true,
    petsAllowed: true,
    photos: [],
    status: 'PUBLISHED',
  };
  const closedListing = {
    ...openListing,
    id: 'listing-closed',
    title: 'Phòng đã đóng',
    status: 'CLOSED',
  };
  const openRequest = {
    id: 'req-open',
    listingId: openListing.id,
    requesterId: 'user-b',
    requesterName: 'Bình',
    listingTitle: openListing.title,
    listingStatus: 'PUBLISHED',
    preferredAt: '2027-01-12T09:00:00Z',
    occupantCount: 1,
    hasPets: false,
    note: 'Xem buổi sáng',
    status: 'PENDING',
    createdAt: '2026-12-21T10:00:00Z',
    updatedAt: '2026-12-21T10:00:00Z',
  };
  const closedRequest = {
    ...openRequest,
    id: 'req-closed',
    listingId: closedListing.id,
    requesterName: 'Chi',
    listingTitle: closedListing.title,
    listingStatus: 'CLOSED',
  };

  fetchMock
    .mockResolvedValueOnce(response({ accessToken: 'owner-token' }))
    .mockResolvedValueOnce(response(user))
    .mockResolvedValueOnce(
      response({ items: [openListing, closedListing], page: 0, totalPages: 1 }),
    )
    .mockResolvedValueOnce(
      response({ items: [openRequest], page: 0, totalPages: 1 }),
    )
    .mockResolvedValueOnce(response({ ...openRequest, status: 'ACCEPTED' }))
    .mockResolvedValueOnce(
      response({ items: [closedRequest], page: 0, totalPages: 1 }),
    )
    .mockResolvedValueOnce(response({ ...closedRequest, status: 'REJECTED' }));

  try {
    await ReactTestRenderer.act(() => {
      field('Email').props.onChangeText('anna@example.test');
      field('Mật khẩu').props.onChangeText('test-password');
    });
    await ReactTestRenderer.act(async () => button('Đăng nhập').props.onPress());
    await ReactTestRenderer.act(async () =>
      button('Tin của tôi').props.onPress(),
    );

    const requestButtons = view.root.findAll(
      item =>
        item.props.accessibilityLabel === 'Yêu cầu nhận được' &&
        typeof item.props.onPress === 'function',
    );
    expect(requestButtons).toHaveLength(2);

    // Published listing: accept pending request
    await ReactTestRenderer.act(async () => requestButtons[0].props.onPress());
    expect(texts()).toContain('Bình');
    expect(texts()).toContain('Đang chờ');
    expect(button('Chấp nhận')).toBeDefined();
    expect(button('Từ chối')).toBeDefined();

    await ReactTestRenderer.act(async () => button('Chấp nhận').props.onPress());
    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/api\/v1\/viewing-requests\/req-open\/status$/),
      expect.objectContaining({
        method: 'PATCH',
        headers: expect.objectContaining({
          Authorization: 'Bearer owner-token',
        }),
        body: JSON.stringify({ status: 'ACCEPTED' }),
      }),
    );
    expect(texts()).toContain('Đã chấp nhận');

    // Back to Tin của tôi and open Closed listing: hide Chấp nhận, allow Từ chối
    await ReactTestRenderer.act(() => button('Quay lại').props.onPress());
    const requestButtonsAgain = view.root.findAll(
      item =>
        item.props.accessibilityLabel === 'Yêu cầu nhận được' &&
        typeof item.props.onPress === 'function',
    );
    await ReactTestRenderer.act(async () =>
      requestButtonsAgain[1].props.onPress(),
    );
    expect(texts()).toContain('Chi');
    expect(button('Chấp nhận')).toBeUndefined();
    expect(button('Từ chối')).toBeDefined();

    await ReactTestRenderer.act(async () => button('Từ chối').props.onPress());
    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/api\/v1\/viewing-requests\/req-closed\/status$/),
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ status: 'REJECTED' }),
      }),
    );
    expect(texts()).toContain('Đã từ chối');
  } finally {
    alertSpy.mockRestore();
  }
});

test('updates received requests summary badge to Đã đóng after a 409 conflict reload', async () => {
  const openListing = {
    id: 'listing-closing',
    title: 'Phòng vừa đóng',
    wardCommune: 'Cầu Giấy',
    provinceCity: 'Hà Nội',
    monthlyRent: 2500000,
    areaM2: 22,
    maxOccupants: 2,
    furnished: true,
    petsAllowed: true,
    photos: [],
    status: 'PUBLISHED',
  };
  const pendingReq = {
    id: 'req-closing',
    listingId: openListing.id,
    requesterId: 'user-b',
    requesterName: 'Bình',
    listingTitle: openListing.title,
    listingStatus: 'PUBLISHED',
    preferredAt: '2027-01-12T09:00:00Z',
    occupantCount: 1,
    hasPets: false,
    note: '',
    status: 'PENDING',
    createdAt: '2026-12-21T10:00:00Z',
    updatedAt: '2026-12-21T10:00:00Z',
  };

  fetchMock
    .mockResolvedValueOnce(response({ accessToken: 'owner-token' }))
    .mockResolvedValueOnce(response(user))
    .mockResolvedValueOnce(
      response({ items: [openListing], page: 0, totalPages: 1 }),
    )
    .mockResolvedValueOnce(
      response({ items: [pendingReq], page: 0, totalPages: 1 }),
    )
    .mockResolvedValueOnce(
      response(
        null,
        'Tin phòng không còn công khai nên không thể chấp nhận yêu cầu này.',
        409,
      ),
    )
    .mockResolvedValueOnce(
      response({
        items: [{ ...pendingReq, listingStatus: 'CLOSED' }],
        page: 0,
        totalPages: 1,
      }),
    );

  await ReactTestRenderer.act(() => {
    field('Email').props.onChangeText('anna@example.test');
    field('Mật khẩu').props.onChangeText('test-password');
  });
  await ReactTestRenderer.act(async () => button('Đăng nhập').props.onPress());
  await ReactTestRenderer.act(async () => button('Tin của tôi').props.onPress());
  await ReactTestRenderer.act(async () =>
    button('Yêu cầu nhận được').props.onPress(),
  );
  expect(texts()).toContain('Đang công khai');

  await ReactTestRenderer.act(async () => button('Chấp nhận').props.onPress());
  expect(texts()).toContain('Đã đóng');
  expect(texts()).not.toContain('Đang công khai');
  expect(button('Chấp nhận')).toBeUndefined();
});

test('requests a password reset code, surfaces invalid/expired errors, and resets password on valid code', async () => {
  fetchMock
    .mockResolvedValueOnce(response(null, 'Nếu email đã được đăng ký, mã khôi phục 6 chữ số đã được gửi tới hộp thư của bạn.'))
    .mockResolvedValueOnce(response(null, 'Mã khôi phục không đúng hoặc đã được sử dụng.', 400))
    .mockResolvedValueOnce(response(null, 'Mã khôi phục đã hết hạn. Vui lòng yêu cầu mã mới.', 400))
    .mockResolvedValueOnce(response(null, 'Đặt lại mật khẩu thành công.'));

  await ReactTestRenderer.act(() => {
    field('Email').props.onChangeText('anna@example.test');
  });
  await ReactTestRenderer.act(() => button('Quên mật khẩu').props.onPress());
  expect(field('Email').props.value).toBe('anna@example.test');

  await ReactTestRenderer.act(async () => button('Gửi mã khôi phục').props.onPress());
  expect(fetchMock).toHaveBeenLastCalledWith(
    expect.stringMatching(/\/api\/v1\/auth\/forgot-password$/),
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ email: 'anna@example.test' }),
    }),
  );

  // Client-side validation blocks non-6-digit codes
  await ReactTestRenderer.act(() => {
    field('Mã khôi phục').props.onChangeText('123');
    field('Mật khẩu mới').props.onChangeText('new-password');
    field('Xác nhận mật khẩu mới').props.onChangeText('new-password');
  });
  await ReactTestRenderer.act(async () => button('Đặt lại mật khẩu').props.onPress());
  expect(texts()).toContain('Mã khôi phục phải gồm đúng 6 chữ số.');
  expect(fetchMock).toHaveBeenCalledTimes(1);

  // Wrong code error from backend
  await ReactTestRenderer.act(() => {
    field('Mã khôi phục').props.onChangeText('000000');
  });
  await ReactTestRenderer.act(async () => button('Đặt lại mật khẩu').props.onPress());
  expect(texts()).toContain('Mã khôi phục không đúng hoặc đã được sử dụng.');

  // Expired code error from backend
  await ReactTestRenderer.act(() => {
    field('Mã khôi phục').props.onChangeText('111111');
  });
  await ReactTestRenderer.act(async () => button('Đặt lại mật khẩu').props.onPress());
  expect(texts()).toContain('Mã khôi phục đã hết hạn. Vui lòng yêu cầu mã mới.');

  // Valid code returns to sign-in with email preserved and notice visible
  await ReactTestRenderer.act(() => {
    field('Mã khôi phục').props.onChangeText('246810');
  });
  await ReactTestRenderer.act(async () => button('Đặt lại mật khẩu').props.onPress());
  expect(fetchMock).toHaveBeenLastCalledWith(
    expect.stringMatching(/\/api\/v1\/auth\/reset-password$/),
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({
        email: 'anna@example.test',
        code: '246810',
        newPassword: 'new-password',
      }),
    }),
  );
  expect(button('Đăng nhập')).toBeDefined();
  expect(field('Email').props.value).toBe('anna@example.test');
  expect(texts()).toContain(
    'Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới.',
  );
});
