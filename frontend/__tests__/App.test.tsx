import React from 'react';
import { Text, TextInput } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import AuthScreen from '../src/auth/AuthScreen';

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

test('creates a draft from Tin của tôi and publishes it with the owner token', async () => {
  const draft = {
    id: 'listing-a',
    title: 'Phòng sáng',
    wardCommune: 'Cầu Giấy',
    provinceCity: 'Hà Nội',
    monthlyRent: 2200000,
    photos: [],
    status: 'DRAFT',
  };
  fetchMock
    .mockResolvedValueOnce(response({ accessToken: 'test-token' }))
    .mockResolvedValueOnce(response(user))
    .mockResolvedValueOnce(response({ items: [], page: 0, totalPages: 0 }))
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
  expect(JSON.parse(fetchMock.mock.calls[3][1].body)).toMatchObject({
    title: 'Phòng sáng',
    monthlyRent: 2200000,
    areaM2: 20.5,
    maxOccupants: 2,
  });
  await ReactTestRenderer.act(async () =>
    button('Đăng công khai').props.onPress(),
  );
  expect(texts()).toContain('Đang công khai');
  expect(fetchMock).toHaveBeenLastCalledWith(
    expect.stringMatching(/\/api\/v1\/listings\/listing-a\/status$/),
    expect.objectContaining({
      method: 'PATCH',
      headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
      body: JSON.stringify({ status: 'PUBLISHED' }),
    }),
  );
});
