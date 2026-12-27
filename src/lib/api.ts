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

async function postJson<TResponse>(url: string, body: unknown): Promise<TResponse> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // Non-JSON response fallback
  }

  if (!response.ok) {
    const serverMessage =
      payload && typeof payload === 'object' && 'error' in payload && typeof (payload as { error: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : `Request failed (${response.status}). Please try again.`;
    throw new Error(serverMessage);
  }

  return payload as TResponse;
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
