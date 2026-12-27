import type {
  DecodeBillResponse,
  DraftComplaintRequest,
  DraftComplaintResponse,
  ExplainChargesRequest,
  ExplainChargesResponse,
  ReadMeterResponse,
  SavingTipsRequest,
  SavingTipsResponse,
} from '../../api/_lib/types';

const REQUEST_TIMEOUT_MS = 45_000;
const MAX_ATTEMPTS = 2;
const RETRYABLE_STATUSES = new Set([502, 503, 504]);

async function postJson<TResponse>(url: string, body: unknown): Promise<TResponse> {
  const serialized = JSON.stringify(body);
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: serialized,
        signal: controller.signal,
      });

      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        // Non-JSON response fallback (e.g. gateway timeout HTML)
      }

      if (response.ok) {
        return payload as TResponse;
      }

      const serverMessage =
        payload &&
        typeof payload === 'object' &&
        'error' in payload &&
        typeof (payload as { error: unknown }).error === 'string'
          ? (payload as { error: string }).error
          : response.status === 504
          ? 'The server timed out while analyzing your request. Please try again with a clearer, smaller photo.'
          : `Request failed (${response.status}). Please try again.`;

      lastError = new Error(serverMessage);

      if (!RETRYABLE_STATUSES.has(response.status) || attempt === MAX_ATTEMPTS) {
        throw lastError;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        lastError = new Error(
          'The request timed out after 45 seconds. Please check your connection and try again with a clearer, closer photo.'
        );
      } else if (err instanceof TypeError) {
        lastError = new Error(
          'Could not reach the server. Please check your internet connection and try again.'
        );
      } else if (err instanceof Error) {
        // Non-retryable error explicitly thrown above
        if (err === lastError) throw err;
        lastError = err;
      } else {
        lastError = new Error('Something went wrong. Please try again.');
      }

      if (attempt === MAX_ATTEMPTS) {
        throw lastError;
      }
    } finally {
      window.clearTimeout(timer);
    }

    await new Promise((resolve) => window.setTimeout(resolve, 750));
  }

  throw lastError ?? new Error('Request failed. Please try again.');
}

export function decodeBillImage(imageBase64: string, mimeType: string): Promise<DecodeBillResponse> {
  return postJson<DecodeBillResponse>('/api/decode-bill', { imageBase64, mimeType });
}

export function explainBillCharges(req: ExplainChargesRequest): Promise<ExplainChargesResponse> {
  return postJson<ExplainChargesResponse>('/api/explain-charges', req);
}

export function readMeterImage(imageBase64: string, mimeType: string): Promise<ReadMeterResponse> {
  return postJson<ReadMeterResponse>('/api/read-meter', { imageBase64, mimeType });
}

export function fetchSavingTips(req: SavingTipsRequest): Promise<SavingTipsResponse> {
  return postJson<SavingTipsResponse>('/api/saving-tips', req);
}

export function draftComplaintLetter(req: DraftComplaintRequest): Promise<DraftComplaintResponse> {
  return postJson<DraftComplaintResponse>('/api/draft-complaint', req);
}
