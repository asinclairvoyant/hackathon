import axios from 'axios';

export function readableError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data: unknown = error.response?.data;
    if (data && typeof data === 'object') {
      const details = data as { message?: unknown; error?: unknown };
      const message = details.message ?? details.error;
      if (typeof message === 'string' && message.trim()) return message.trim();
    }
    if (!error.response) return 'Unable to connect. Please check your connection and try again.';
  }
  return error instanceof Error && error.message ? error.message : 'Something went wrong';
}

export const getApiErrorMessage = readableError;
