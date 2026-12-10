import { API_BASE_URL } from '../config/api';

export type User = {
  id: string;
  fullName: string;
  email: string;
};

export type Credentials = { email: string; password: string };
type LoginResult = {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: User;
};
type ApiResponse<T> = { message: string; data: T };

export class AuthApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'AuthApiError';
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (!API_BASE_URL) {
    throw new Error('Chưa cấu hình địa chỉ HTTPS của máy chủ.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    let response: Response;
    try {
      response = await fetch(API_BASE_URL + '/api/v1/auth' + path, {
        ...options,
        headers: {
          Accept: 'application/json',
          'Accept-Language': 'vi',
          ...options.headers,
        },
        signal: controller.signal,
      });
    } catch {
      throw new Error('Không kết nối được máy chủ. Vui lòng thử lại.');
    }

    const payload: ApiResponse<T> | null = await response
      .json()
      .catch(() => null);
    if (!response.ok) {
      throw new AuthApiError(
        response.status < 500 && payload?.message
          ? payload.message
          : 'Máy chủ chưa xử lý được yêu cầu. Vui lòng thử lại.',
        response.status,
      );
    }
    if (!payload?.data) {
      throw new Error('Phản hồi từ máy chủ không hợp lệ.');
    }
    return payload.data;
  } finally {
    clearTimeout(timeout);
  }
}

function post<T>(
  path: string,
  body: Credentials | (Credentials & { fullName: string }),
) {
  return request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export const authApi = {
  register: (input: Credentials & { fullName: string }) =>
    post<User>('/register', input),
  login: (input: Credentials) => post<LoginResult>('/login', input),
  me: (token: string) =>
    request<User>('/me', { headers: { Authorization: 'Bearer ' + token } }),
};
