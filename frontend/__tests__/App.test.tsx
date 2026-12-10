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
