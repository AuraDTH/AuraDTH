import type { IncomingMessage, ServerResponse } from 'http';
import { Readable } from 'stream';
import { isSafeExternalUrl } from '../../src/server/iptvStore';
import { getQueryParams, sendJson } from '../../src/server/vercelHttp';
import { rewriteM3u8Playlist } from '../../src/utils/iptvData';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const qs = getQueryParams(req);
  const rawUrl = qs.get('url') || '';
  const parsed = isSafeExternalUrl(rawUrl);
  if (!parsed) {
    sendJson(res, 400, { error: 'Invalid or disallowed stream URL' });
    return;
  }

  const ref = qs.get('ref') || '';
  const ua = qs.get('ua') || '';

  const headers: Record<string, string> = {
    'User-Agent':
      ua ||
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
    Accept: '*/*',
  };
  if (ref) headers['Referer'] = ref;
  if (typeof req.headers.range === 'string') {
    headers['Range'] = req.headers.range;
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      method: 'GET',
      headers,
      redirect: 'follow',
      signal: AbortSignal.timeout(14000),
    });

    if (!upstream.ok && upstream.status !== 206) {
      res.statusCode = upstream.status;
      res.end(`Upstream stream returned ${upstream.status}`);
      return;
    }

    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
    const finalUrl = upstream.url || parsed.toString();
    const looksLikeM3u8 =
      contentType.includes('mpegurl') ||
      contentType.includes('m3u8') ||
      finalUrl.toLowerCase().includes('.m3u8');

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

    if (looksLikeM3u8) {
      const text = await upstream.text();
      const extraParts: string[] = [];
      if (ref) extraParts.push(`ref=${encodeURIComponent(ref)}`);
      if (ua) extraParts.push(`ua=${encodeURIComponent(ua)}`);
      const rewritten = rewriteM3u8Playlist(
        text,
        finalUrl,
        '/api/proxy/stream',
        extraParts.join('&')
      );
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      res.end(rewritten);
      return;
    }

    if (contentType.startsWith('text/plain')) {
      const text = await upstream.text();
      if (text.trimStart().startsWith('#EXTM3U')) {
        const extraParts: string[] = [];
        if (ref) extraParts.push(`ref=${encodeURIComponent(ref)}`);
        if (ua) extraParts.push(`ua=${encodeURIComponent(ua)}`);
        const rewritten = rewriteM3u8Playlist(
          text,
          finalUrl,
          '/api/proxy/stream',
          extraParts.join('&')
        );
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
        res.end(rewritten);
        return;
      }
      res.statusCode = upstream.status;
      res.setHeader('Content-Type', contentType || 'text/plain');
      res.end(text);
      return;
    }

    res.statusCode = upstream.status;
    res.setHeader('Content-Type', contentType || 'video/mp2t');
    const contentLength = upstream.headers.get('content-length');
    if (contentLength) res.setHeader('Content-Length', contentLength);
    const acceptRanges = upstream.headers.get('accept-ranges');
    if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
    const contentRange = upstream.headers.get('content-range');
    if (contentRange) res.setHeader('Content-Range', contentRange);

    if (!upstream.body) {
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(
      upstream.body as unknown as import('stream/web').ReadableStream
    );
    nodeStream.on('error', () => {
      if (!res.headersSent) res.statusCode = 502;
      res.end();
    });
    res.on('close', () => {
      nodeStream.destroy();
    });
    nodeStream.pipe(res);
  } catch (err) {
    if (!res.headersSent) {
      sendJson(res, 502, {
        error: err instanceof Error ? err.message : 'Stream proxy error',
      });
    }
  }
}
