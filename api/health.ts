import type { IncomingMessage, ServerResponse } from 'http';
import { hasCachedDirectory } from './_lib/iptvStore.js';
import { sendJson } from './_lib/vercelHttp.js';

export default function handler(_req: IncomingMessage, res: ServerResponse) {
  sendJson(res, 200, { ok: true, cached: hasCachedDirectory(), ws: false });
}
