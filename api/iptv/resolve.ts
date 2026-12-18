import type { IncomingMessage, ServerResponse } from 'http';
import { getDirectory, resolveChannelFromDirectory } from '../_lib/iptvStore.js';
import { getQueryParams, sendJson } from '../_lib/vercelHttp.js';
import { slugify } from '../../src/utils/iptvData.js';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const qs = getQueryParams(req);
    const dir = await getDirectory(false);
    const countrySlug = qs.get('countrySlug') ? slugify(qs.get('countrySlug') || '') : '';
    const languageSlug = qs.get('languageSlug') ? slugify(qs.get('languageSlug') || '') : '';
    const channelSlug = qs.get('channelSlug') ? slugify(qs.get('channelSlug') || '') : '';

    if (!channelSlug) {
      sendJson(res, 404, { error: 'Channel route not found' });
      return;
    }

    const found = resolveChannelFromDirectory(dir, countrySlug, languageSlug, channelSlug);
    if (!found) {
      sendJson(res, 404, { error: 'Channel not found' });
      return;
    }

    sendJson(res, 200, { channel: found });
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Resolve error',
    });
  }
}
