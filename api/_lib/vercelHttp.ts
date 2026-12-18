import type { IncomingMessage, ServerResponse } from 'http';

export function getQueryParams(req: IncomingMessage): URLSearchParams {
  const host = req.headers.host || 'localhost';
  const rawUrl = req.url || '/';
  const parsed = new URL(rawUrl, `https://${host}`);
  return parsed.searchParams;
}

export function sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.end(JSON.stringify(data));
}
