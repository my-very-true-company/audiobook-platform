import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3003';

/** Same contract as the API's DomainExceptionFilter. */
export interface ApiErrorBody {
  statusCode: number;
  code?: string;
  message: string | string[];
  details?: Record<string, unknown> | null;
}

export const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  timeout: 30_000,
});

interface Retryable extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

let refreshing: Promise<void> | null = null;

/** Access tokens are short-lived httpOnly cookies; refresh transparently on 401. */
api.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const original = error.config as Retryable | undefined;
    if (error.response?.status !== 401 || !original || original._retry || original.url?.includes('/auth/')) {
      return Promise.reject(error);
    }
    original._retry = true;
    refreshing ??= api
      .post('/auth/refresh')
      .then(() => undefined)
      .finally(() => {
        refreshing = null;
      });
    try {
      await refreshing;
      return api(original);
    } catch {
      return Promise.reject(error);
    }
  },
);

export const errorCode = (e: unknown): string | null =>
  ((e as AxiosError<ApiErrorBody>)?.response?.data?.code as string | undefined) ?? null;

export const errorMessage = (e: unknown): string => {
  const data = (e as AxiosError<ApiErrorBody>)?.response?.data;
  if (!data) return 'ارتباط با سرور برقرار نشد';
  return Array.isArray(data.message) ? data.message.join('، ') : data.message;
};

export const get = async <T>(url: string, params?: Record<string, unknown>) => (await api.get<T>(url, { params })).data;
export const post = async <T>(url: string, body?: unknown) => (await api.post<T>(url, body)).data;
export const put = async <T>(url: string, body?: unknown) => (await api.put<T>(url, body)).data;
export const patch = async <T>(url: string, body?: unknown) => (await api.patch<T>(url, body)).data;
export const del = async <T>(url: string) => (await api.delete<T>(url)).data;
