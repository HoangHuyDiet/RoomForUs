import { request } from '../api/client';
export { ApiError as AuthApiError } from '../api/client';

export type User = {
  id: string;
  fullName: string;
  email: string;
  phone?: string | null;
  paymentQrUrl?: string | null;
};

export type Credentials = { email: string; password: string };
type LoginResult = {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: User;
};

function post<T>(
  path: string,
  body: Credentials | (Credentials & { fullName: string; paymentQrBase64?: string }),
) {
  return request<T>('/auth' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export const authApi = {
  requestPasswordChangeCode: (token: string) =>
    request<null>('/auth/me/password/otp', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token },
    }),
  changePasswordWithCode: (token: string, code: string, newPassword: string) =>
    request<null>('/auth/me/password', {
      method: 'PATCH',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, newPassword }),
    }),
  register: (
    input: Credentials & { fullName: string; paymentQrBase64?: string },
  ) => post<User>('/register', input),
  login: (input: Credentials) => post<LoginResult>('/login', input),
  forgotPassword: (email: string) =>
    request<null>('/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    }),
  resetPassword: (input: { email: string; code: string; newPassword: string }) =>
    request<null>('/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }),
  me: (token: string) =>
    request<User>('/auth/me', {
      headers: { Authorization: 'Bearer ' + token },
    }),
  updatePhone: (token: string, phone: string) =>
    request<User>('/auth/me/phone', {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ phone }),
    }),
  uploadPaymentQr: (
    token: string,
    file: { uri: string; type?: string; name?: string },
  ) => {
    const form = new FormData();
    form.append('file', {
      uri: file.uri,
      type: file.type || 'image/png',
      name: file.name || 'payment-qr.png',
    } as unknown as Blob);
    return request<User>('/auth/me/payment-qr', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token },
      body: form,
    });
  },
  removePaymentQr: (token: string) =>
    request<User>('/auth/me/payment-qr', {
      method: 'DELETE',
      headers: { Authorization: 'Bearer ' + token },
    }),
};
