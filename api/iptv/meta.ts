import type { IncomingMessage, ServerResponse } from 'http';
import { getDirectory } from '../../src/server/iptvStore';
import { getQueryParams, sendJson } from '../../src/server/vercelHttp';
import {
  getAvailableCategoriesForFilter,
  getAvailableLanguagesForCountry,
} from '../../src/utils/iptvData';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const qs = getQueryParams(req);
    const force = qs.get('refresh') === '1';
    const country = qs.get('country') || 'ALL';
    const language = qs.get('language') || 'ALL';

    const dir = await getDirectory(force);
    const totalAvailable = dir.channels.filter((c) => c.isAvailable).length;
    const languagesForCountry = getAvailableLanguagesForCountry(
      dir.channels,
      country,
      dir.languages
    );
    const categoriesForFilter = getAvailableCategoriesForFilter(
      dir.channels,
      country,
      language,
      dir.categories
    );

    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    sendJson(res, 200, {
      countries: dir.countries,
      languages: languagesForCountry,
      categories: categoriesForFilter,
      totalChannels: dir.channels.length,
      totalAvailable,
      totalStreams: dir.totalStreams,
      updatedAt: dir.updatedAt,
      source: dir.source,
    });
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Failed to load IPTV metadata',
    });
  }
}
