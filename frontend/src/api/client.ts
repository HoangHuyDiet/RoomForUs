import { API_BASE_URL } from '../config/api';

type ApiResponse<T> = { message: string; data: T };

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  if (!API_BASE_URL) {
    throw new Error('Chưa cấu hình địa chỉ HTTPS của máy chủ.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    let response: Response;
    try {
      response = await fetch(API_BASE_URL + '/api/v1' + path, {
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
      throw new ApiError(
        response.status < 500 && payload?.message
          ? payload.message
          : 'Máy chủ chưa xử lý được yêu cầu. Vui lòng thử lại.',
        response.status,
      );
    }
    if (!payload || !Object.prototype.hasOwnProperty.call(payload, 'data')) {
      throw new Error('Phản hồi từ máy chủ không hợp lệ.');
    }
    return payload.data;
  } finally {
    clearTimeout(timeout);
  }
}
