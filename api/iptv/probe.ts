import type { IncomingMessage, ServerResponse } from 'http';
import { isSafeExternalUrl } from '../../src/server/iptvStore';
import { getQueryParams, sendJson } from '../../src/server/vercelHttp';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const qs = getQueryParams(req);
  const rawUrl = qs.get('url') || '';
  const parsed = isSafeExternalUrl(rawUrl);
  if (!parsed) {
    sendJson(res, 400, { ok: false, status: 400, error: 'Invalid stream URL' });
    return;
  }

  const ref = qs.get('ref') || '';
  const ua = qs.get('ua') || '';
  const headers: Record<string, string> = {
    'User-Agent': ua || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  };
  if (ref) headers['Referer'] = ref;

  const started = Date.now();
  try {
    const upstream = await fetch(parsed.toString(), {
      method: 'GET',
      headers,
      redirect: 'follow',
      signal: AbortSignal.timeout(4500),
    });
    const latencyMs = Date.now() - started;
    const contentType = upstream.headers.get('content-type') || '';
    try {
      await upstream.body?.cancel();
    } catch {
      // ignore
    }
    sendJson(res, 200, {
      ok: upstream.ok,
      status: upstream.status,
      contentType,
      latencyMs,
    });
  } catch {
    sendJson(res, 200, {
      ok: false,
      status: 0,
      contentType: '',
      latencyMs: Date.now() - started,
    });
  }
}
