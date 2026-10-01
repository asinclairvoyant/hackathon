import axios from 'axios';

/** Convert a failed request into a short, user-facing message. */
export function getApiErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!axios.isAxiosError(error)) return fallback;

  const data: unknown = error.response?.data;
  if (data && typeof data === 'object') {
    const details = data as { message?: unknown; error?: unknown };
    const message = details.message ?? details.error;
    if (typeof message === 'string' && message.trim()) return message.trim();
  }

  if (!error.response) return 'Unable to connect. Please check your connection and try again.';
  return fallback;
}
