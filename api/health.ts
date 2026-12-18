import type { IncomingMessage, ServerResponse } from 'http';
import { hasCachedDirectory } from '../src/server/iptvStore';
import { sendJson } from '../src/server/vercelHttp';

export default function handler(_req: IncomingMessage, res: ServerResponse) {
  sendJson(res, 200, { ok: true, cached: hasCachedDirectory(), ws: false });
}
