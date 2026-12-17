/** Prefer actionable API messages; never display HTML proxy errors or generic HTTP labels. */
export function apiErrorMessage(body: unknown, status: number, fallback = 'Unable to complete this request. Please retry.'): string {
  const data = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  for (const value of [data.message, data.detail, data.error]) {
    if (typeof value === 'string' && value.trim() && !/^(Bad Request|Unauthorized|Forbidden|Not Found|Internal Server Error|Service Unavailable)$/i.test(value.trim()) && !/<(?:html|!doctype)/i.test(value)) return value;
  }
  const messages: Record<number, string> = {
    400: 'Check the submitted details and try again.',
    401: 'Your session has expired or could not be verified. Please sign in again.',
    403: 'You do not have permission to perform this action.',
    404: 'The requested item is no longer available. Refresh and try again.',
    409: 'This record changed or already exists. Refresh and try again.',
    413: 'This file is too large. Choose a smaller file and try again.',
    429: 'Too many requests. Please wait before trying again.',
    500: 'We could not complete your request. Please try again later.',
    502: 'The service is temporarily unavailable. Please try again shortly.',
    503: 'The service is temporarily unavailable. Please try again shortly.',
    504: 'The service took too long to respond. Please try again.',
  };
  return messages[status] || fallback;
}
export async function responseErrorMessage(response: Response, fallback?: string): Promise<string> {
  const body: unknown = await response.json().catch(() => ({}));
  return apiErrorMessage(body, response.status, fallback);
}
