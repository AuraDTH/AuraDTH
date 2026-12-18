import type { IncomingMessage, ServerResponse } from 'http';
import type { AvailabilityFilter } from '../../src/types/iptv';
import { getDirectory } from '../../src/server/iptvStore';
import { getQueryParams, sendJson } from '../../src/server/vercelHttp';
import { filterChannels } from '../../src/utils/iptvData';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const qs = getQueryParams(req);
    const dir = await getDirectory(false);
    const country = qs.get('country') || 'ALL';
    const language = qs.get('language') || 'ALL';
    const category = qs.get('category') || 'ALL';
    const availability = (qs.get('availability') || 'all') as AvailabilityFilter;
    const favoritesOnly = qs.get('favoritesOnly') === '1';
    const favParam = qs.get('favorites') || '';
    const favoriteIds = favParam
      ? new Set(
          favParam
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        )
      : undefined;
    const searchQuery = qs.get('q') || '';
    const offset = Math.max(0, Number(qs.get('offset')) || 0);
    const limit = Math.min(1500, Math.max(1, Number(qs.get('limit')) || 350));

    const filtered = filterChannels(dir.channels, {
      country,
      language,
      category,
      availability,
      favoritesOnly,
      favoriteIds,
      searchQuery,
    });

    const availableCount = filtered.filter((c) => c.isAvailable).length;
    const unavailableCount = filtered.length - availableCount;
    const slice = filtered.slice(offset, offset + limit);

    res.setHeader('Cache-Control', 's-maxage=120, stale-while-revalidate=300');
    sendJson(res, 200, {
      channels: slice,
      total: filtered.length,
      availableCount,
      unavailableCount,
      hasMore: offset + slice.length < filtered.length,
      source: dir.source,
    });
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Failed to query channels',
    });
  }
}
