import { API_BASE_URL } from '../config/api';

type ApiResponse<T> = { code?: string; message: string; data: T };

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

  const isFormData = options.body instanceof FormData;
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    isFormData ? 30_000 : 12_000,
  );
  try {
    let response: Response;
    try {
      if (isFormData) {
        response = await new Promise<Response>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          const url = API_BASE_URL + '/api/v1' + path;
          xhr.open(options.method || 'POST', url);
          xhr.timeout = 30_000;
          const headers: Record<string, string> = {
            Accept: 'application/json',
            'Accept-Language': 'vi',
            ...(options.headers as Record<string, string> | undefined),
          };
          for (const [key, value] of Object.entries(headers)) {
            xhr.setRequestHeader(key, value);
          }
          xhr.onload = () => {
            resolve({
              ok: xhr.status >= 200 && xhr.status < 300,
              status: xhr.status,
              json: async () => JSON.parse(xhr.responseText),
            } as unknown as Response);
          };
          xhr.onerror = () => {
            if (__DEV__) {
              console.warn(
                '[API FormData error]',
                path,
                'status=' + xhr.status,
                'response=' + String((xhr as unknown as { _response?: unknown })._response),
              );
            }
            reject(
              new TypeError(
                'XHR error: ' +
                  String((xhr as unknown as { _response?: unknown })._response || xhr.status),
              ),
            );
          };
          xhr.ontimeout = () => {
            if (__DEV__) {
              console.warn('[API FormData timeout]', path);
            }
            const err = new Error('Timeout');
            err.name = 'AbortError';
            reject(err);
          };
          xhr.onabort = () => {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          };
          xhr.send(options.body as FormData);
        });
      } else {
        response = await fetch(API_BASE_URL + '/api/v1' + path, {
          ...options,
          headers: {
            Accept: 'application/json',
            'Accept-Language': 'vi',
            ...options.headers,
          },
          signal: controller.signal,
        });
      }
    } catch (err) {
      if (__DEV__) {
        console.warn('[API]', path, err);
      }
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Yêu cầu quá thời gian chờ. Vui lòng thử lại.');
      }
      throw new Error('Không kết nối được máy chủ. Vui lòng thử lại.');
    }

    const payload: ApiResponse<T> | null = await response
      .json()
      .catch(() => null);
    if (!response.ok) {
      throw new ApiError(
        (response.status < 500 || payload?.code === 'VERIFICATION_UNAVAILABLE') && payload?.message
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
