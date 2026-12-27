import type { IncomingMessage, ServerResponse } from 'node:http';
import { ApiError, mapGeminiError } from './gemini.ts';

export interface ServerlessRequest extends IncomingMessage {
  method?: string;
  body?: unknown;
}

export interface ServerlessResponse extends ServerResponse {
  status: (code: number) => ServerlessResponse;
  json: (payload: unknown) => void;
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  if (res.writableEnded) return;
  const maybeVercel = res as Partial<ServerlessResponse>;
  if (typeof maybeVercel.status === 'function' && typeof maybeVercel.json === 'function') {
    maybeVercel.status(statusCode).json(payload);
    return;
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export function createVercelPostHandler<T>(handler: (body: unknown) => Promise<T>) {
  return async function vercelHandler(req: ServerlessRequest, res: ServerlessResponse): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
      return;
    }

    try {
      const result = await handler(req.body);
      sendJson(res, 200, result);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : mapGeminiError(err);
      sendJson(res, apiErr.status, {
        error: apiErr.message,
        code: apiErr.code,
      });
    }
  };
}
