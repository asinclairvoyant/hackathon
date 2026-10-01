import type { AxiosRequestConfig } from 'axios';
import apiClient from './index';

/** Small typed convenience wrapper; calling the exported axios client directly is also fine. */
export async function apiRequest<T>(config: AxiosRequestConfig): Promise<T> {
  const response = await apiClient.request<T>(config);
  return response.data;
}
