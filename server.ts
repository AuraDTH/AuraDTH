import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Readable } from 'stream';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  AvailabilityFilter,
  CategoryMeta,
  ChannelRecord,
  CountryMeta,
  LanguageMeta,
  RawCategory,
  RawChannel,
  RawCountry,
  RawFeed,
  RawLanguage,
  RawLogo,
  RawStream,
} from './src/types/iptv.ts';
import {
  buildChannelDirectory,
  buildChannelRoutePath,
  filterChannels,
  getAvailableCategoriesForFilter,
  getAvailableLanguagesForCountry,
  rewriteM3u8Playlist,
  slugify,
} from './src/utils/iptvData.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IPTV_API_BASE = 'https://iptv-org.github.io/api';
const CACHE_TTL_MS = 30 * 60 * 1000;
const CANONICAL_ORIGIN = 'https://auradth.cv';

interface CachedDirectory {
  channels: ChannelRecord[];
  channelById: Map<string, ChannelRecord>;
  channelByRoute: Map<string, ChannelRecord>;
  countries: CountryMeta[];
  languages: LanguageMeta[];
  categories: CategoryMeta[];
  totalStreams: number;
  updatedAt: string;
  fetchedAt: number;
  source: 'iptv-org' | 'fallback';
}

let cachedDirectory: CachedDirectory | null = null;
let pendingDirectoryPromise: Promise<CachedDirectory> | null = null;

function indexRoutes(channels: ChannelRecord[]): Map<string, ChannelRecord> {
  const byRoute = new Map<string, ChannelRecord>();
  for (const ch of channels) {
    const route = buildChannelRoutePath(ch, false);
    if (!byRoute.has(route)) {
      byRoute.set(route, ch);
    }
    const countryChannelKey = `/${slugify(ch.countryName || ch.country)}/${slugify(ch.name)}`;
    if (!byRoute.has(countryChannelKey)) {
      byRoute.set(countryChannelKey, ch);
    }
  }
  return byRoute;
}

function buildFallbackDirectory(): CachedDirectory {
  const rawCountries: RawCountry[] = [
    { code: 'IN', name: 'India', languages: ['hin', 'ori', 'eng'], flag: '🇮🇳' },
    { code: 'US', name: 'United States', languages: ['eng'], flag: '🇺🇸' },
    { code: 'GB', name: 'United Kingdom', languages: ['eng'], flag: '🇬🇧' },
  ];
  const rawLanguages: RawLanguage[] = [
    { code: 'ori', name: 'Oriya (macrolanguage)' },
    { code: 'hin', name: 'Hindi' },
    { code: 'eng', name: 'English' },
  ];
  const rawCategories: RawCategory[] = [
    { id: 'news', name: 'News' },
    { id: 'general', name: 'General' },
    { id: 'entertainment', name: 'Entertainment' },
  ];
  const rawChannels: RawChannel[] = [
    {
      id: 'DDOdia.in',
      name: 'DD Odia',
      alt_names: ['ଡିଡି ଓଡ଼ିଆ'],
      country: 'IN',
      categories: ['general'],
    },
    {
      id: 'DDNews.in',
      name: 'DD News',
      alt_names: ['डीडी न्यूज़'],
      country: 'IN',
      categories: ['news'],
    },
    {
      id: 'NASA.us',
      name: 'NASA TV',
      alt_names: [],
      country: 'US',
      categories: ['science'],
    },
  ];
  const rawStreams: RawStream[] = [
    {
      channel: 'NASA.us',
      feed: 'HD',
      title: 'NASA Public HD',
      url: 'https://ntv1.akamaized.net/hls/live/2014075/NASA-NTV1-HLS/master.m3u8',
      quality: '1080p',
    },
  ];
  const rawFeeds: RawFeed[] = [
    { channel: 'DDOdia.in', id: 'SD', name: 'SD', languages: ['ori'] },
    { channel: 'DDNews.in', id: 'HD', name: 'HD', languages: ['hin'] },
    { channel: 'NASA.us', id: 'HD', name: 'HD', languages: ['eng'] },
  ];

  const built = buildChannelDirectory(
    rawChannels,
    rawStreams,
    rawFeeds,
    [],
    rawLanguages,
    rawCountries,
    rawCategories
  );
  const channelById = new Map<string, ChannelRecord>();
  for (const ch of built.channels) {
    channelById.set(ch.id, ch);
  }
  return {
    ...built,
    channelById,
    channelByRoute: indexRoutes(built.channels),
    updatedAt: new Date().toISOString(),
    fetchedAt: Date.now(),
    source: 'fallback',
  };
}

async function fetchJson<T>(endpoint: string): Promise<T> {
  const res = await fetch(`${IPTV_API_BASE}/${endpoint}`, {
    signal: AbortSignal.timeout(20000),
    headers: {
      'Accept': 'application/json',
      'User-Agent': 'AuraDTH-WebTV/1.0',
    },
  });
  if (!res.ok) {
    throw new Error(`IPTV-org fetch failed for ${endpoint}: ${res.status}`);
  }
  return (await res.json()) as T;
}

async function getDirectory(forceRefresh = false): Promise<CachedDirectory> {
  if (!forceRefresh && cachedDirectory && Date.now() - cachedDirectory.fetchedAt < CACHE_TTL_MS) {
    return cachedDirectory;
  }
  if (pendingDirectoryPromise) {
    return pendingDirectoryPromise;
  }

  pendingDirectoryPromise = (async () => {
    try {
      const [channels, streams, feeds, logos, languages, countries, categories] = await Promise.all([
        fetchJson<RawChannel[]>('channels.json'),
        fetchJson<RawStream[]>('streams.json'),
        fetchJson<RawFeed[]>('feeds.json'),
        fetchJson<RawLogo[]>('logos.json'),
        fetchJson<RawLanguage[]>('languages.json'),
        fetchJson<RawCountry[]>('countries.json'),
        fetchJson<RawCategory[]>('categories.json'),
      ]);

      const built = buildChannelDirectory(
        channels,
        streams,
        feeds,
        logos,
        languages,
        countries,
        categories
      );
      const channelById = new Map<string, ChannelRecord>();
      for (const ch of built.channels) {
        channelById.set(ch.id, ch);
      }

      const dir: CachedDirectory = {
        ...built,
        channelById,
        channelByRoute: indexRoutes(built.channels),
        updatedAt: new Date().toISOString(),
        fetchedAt: Date.now(),
        source: 'iptv-org',
      };
      cachedDirectory = dir;
      return dir;
    } catch (err) {
      console.error('Failed to fetch iptv-org dataset:', err);
      if (cachedDirectory) {
        return cachedDirectory;
      }
      const fallback = buildFallbackDirectory();
      cachedDirectory = fallback;
      return fallback;
    } finally {
      pendingDirectoryPromise = null;
    }
  })();

  return pendingDirectoryPromise;
}

function isSafeExternalUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function setupWebRtcSignaling(server: http.Server) {
  const wss = new WebSocketServer({ server, path: '/ws/signal' });

  interface PeerSession {
    id: string;
    ws: WebSocket;
    room: string | null;
  }

  const rooms = new Map<string, Map<string, PeerSession>>();
  let peerSeq = 0;

  const sendJson = (ws: WebSocket, payload: unknown) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  };

  const leaveCurrentRoom = (session: PeerSession) => {
    if (!session.room) return;
    const roomPeers = rooms.get(session.room);
    if (roomPeers) {
      roomPeers.delete(session.id);
      const count = roomPeers.size;
      for (const other of roomPeers.values()) {
        sendJson(other.ws, {
          type: 'peer:left',
          peerId: session.id,
          count,
        });
      }
      if (count === 0) {
        rooms.delete(session.room);
      }
    }
    session.room = null;
  };

  wss.on('connection', (ws) => {
    peerSeq += 1;
    const session: PeerSession = {
      id: `p_${Date.now().toString(36)}_${peerSeq}`,
      ws,
      room: null,
    };

    sendJson(ws, { type: 'welcome', peerId: session.id });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as {
          type?: string;
          room?: string;
          target?: string;
          payload?: unknown;
        };

        if (msg.type === 'join' && typeof msg.room === 'string') {
          const targetRoom = msg.room.trim().slice(0, 200);
          if (!targetRoom) return;
          if (session.room === targetRoom) return;

          leaveCurrentRoom(session);
          session.room = targetRoom;

          let roomPeers = rooms.get(targetRoom);
          if (!roomPeers) {
            roomPeers = new Map();
            rooms.set(targetRoom, roomPeers);
          }
          roomPeers.set(session.id, session);

          const peerIds = Array.from(roomPeers.keys());
          const count = peerIds.length;

          sendJson(ws, {
            type: 'room:peers',
            peers: peerIds,
            count,
          });

          for (const other of roomPeers.values()) {
            if (other.id !== session.id) {
              sendJson(other.ws, {
                type: 'peer:joined',
                peerId: session.id,
                count,
              });
            }
          }
        } else if (msg.type === 'signal' && typeof msg.target === 'string' && session.room) {
          const roomPeers = rooms.get(session.room);
          const recipient = roomPeers?.get(msg.target);
          if (recipient) {
            sendJson(recipient.ws, {
              type: 'signal',
              from: session.id,
              payload: msg.payload,
            });
          }
        }
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(session);
    });
  });
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  const httpServer = http.createServer(app);
  setupWebRtcSignaling(httpServer);

  // Pre-warm cache in background on boot
  void getDirectory(false);

  // Serve GitHub Pages home portal preview locally
  app.use('/gh-home', express.static(path.resolve(__dirname, 'docs')));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, cached: Boolean(cachedDirectory) });
  });

  app.get('/robots.txt', (_req, res) => {
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${CANONICAL_ORIGIN}/sitemap.xml\n`
    );
  });

  app.get('/sitemap.xml', async (_req, res) => {
    try {
      const dir = await getDirectory(false);
      const available = dir.channels.filter((c) => c.isAvailable).slice(0, 2500);
      const urls = [
        `<url><loc>${CANONICAL_ORIGIN}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`,
        ...available.map(
          (ch) =>
            `<url><loc>${CANONICAL_ORIGIN}${buildChannelRoutePath(ch, false)}</loc><changefreq>daily</changefreq><priority>0.8</priority></url>`
        ),
      ];
      res
        .type('application/xml')
        .send(
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`
        );
    } catch {
      res.status(500).send('');
    }
  });

  app.get('/api/iptv/meta', async (req, res) => {
    try {
      const force = req.query.refresh === '1';
      const country = typeof req.query.country === 'string' ? req.query.country : 'ALL';
      const language = typeof req.query.language === 'string' ? req.query.language : 'ALL';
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
      res.json({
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
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load IPTV metadata' });
    }
  });

  app.get('/api/iptv/resolve', async (req, res) => {
    try {
      const dir = await getDirectory(false);
      const countrySlug = typeof req.query.countrySlug === 'string' ? slugify(req.query.countrySlug) : '';
      const languageSlug = typeof req.query.languageSlug === 'string' ? slugify(req.query.languageSlug) : '';
      const channelSlug = typeof req.query.channelSlug === 'string' ? slugify(req.query.channelSlug) : '';

      if (!channelSlug) {
        res.status(404).json({ error: 'Channel route not found' });
        return;
      }

      const fullKey = `/${countrySlug}/${languageSlug}/${channelSlug}`;
      let found = dir.channelByRoute.get(fullKey);
      if (!found && countrySlug) {
        found = dir.channelByRoute.get(`/${countrySlug}/${channelSlug}`);
      }
      if (!found) {
        found = dir.channels.find(
          (c) =>
            slugify(c.name) === channelSlug &&
            (!countrySlug || slugify(c.countryName) === countrySlug || c.country.toLowerCase() === countrySlug)
        );
      }
      if (!found) {
        found = dir.channels.find((c) => slugify(c.name) === channelSlug);
      }

      if (!found) {
        res.status(404).json({ error: 'Channel not found' });
        return;
      }

      res.json({ channel: found });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Resolve error' });
    }
  });

  app.get('/api/iptv/channels', async (req, res) => {
    try {
      const dir = await getDirectory(false);
      const country = typeof req.query.country === 'string' ? req.query.country : 'ALL';
      const language = typeof req.query.language === 'string' ? req.query.language : 'ALL';
      const category = typeof req.query.category === 'string' ? req.query.category : 'ALL';
      const availability = (
        typeof req.query.availability === 'string' ? req.query.availability : 'all'
      ) as AvailabilityFilter;
      const favoritesOnly = req.query.favoritesOnly === '1';
      const favParam = typeof req.query.favorites === 'string' ? req.query.favorites : '';
      const favoriteIds = favParam
        ? new Set(favParam.split(',').map((s) => s.trim()).filter(Boolean))
        : undefined;
      const searchQuery = typeof req.query.q === 'string' ? req.query.q : '';
      const offset = Math.max(0, Number(req.query.offset) || 0);
      const limit = Math.min(1500, Math.max(1, Number(req.query.limit) || 350));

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

      res.json({
        channels: slice,
        total: filtered.length,
        availableCount,
        unavailableCount,
        hasMore: offset + slice.length < filtered.length,
        source: dir.source,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to query channels' });
    }
  });

  app.get('/api/iptv/channel/:id', async (req, res) => {
    try {
      const dir = await getDirectory(false);
      const channel = dir.channelById.get(req.params.id);
      if (!channel) {
        res.status(404).json({ error: 'Channel not found' });
        return;
      }
      res.json({ channel });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Lookup error' });
    }
  });

  app.get('/api/iptv/probe', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const parsed = isSafeExternalUrl(rawUrl);
    if (!parsed) {
      res.status(400).json({ ok: false, status: 400, error: 'Invalid stream URL' });
      return;
    }

    const ref = typeof req.query.ref === 'string' ? req.query.ref : '';
    const ua = typeof req.query.ua === 'string' ? req.query.ua : '';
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
      res.json({
        ok: upstream.ok,
        status: upstream.status,
        contentType,
        latencyMs,
      });
    } catch {
      res.json({
        ok: false,
        status: 0,
        contentType: '',
        latencyMs: Date.now() - started,
      });
    }
  });

  app.get('/api/proxy/stream', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const parsed = isSafeExternalUrl(rawUrl);
    if (!parsed) {
      res.status(400).json({ error: 'Invalid or disallowed stream URL' });
      return;
    }

    const ref = typeof req.query.ref === 'string' ? req.query.ref : '';
    const ua = typeof req.query.ua === 'string' ? req.query.ua : '';

    const headers: Record<string, string> = {
      'User-Agent':
        ua ||
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
      'Accept': '*/*',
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
        res.status(upstream.status).send(`Upstream stream returned ${upstream.status}`);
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
        res.status(200);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
        res.send(rewritten);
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
          res.status(200);
          res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
          res.send(rewritten);
          return;
        }
        res.status(upstream.status);
        res.setHeader('Content-Type', contentType || 'text/plain');
        res.send(text);
        return;
      }

      res.status(upstream.status);
      if (contentType) {
        res.setHeader('Content-Type', contentType);
      } else {
        res.setHeader('Content-Type', 'video/mp2t');
      }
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

      const nodeStream = Readable.fromWeb(upstream.body as unknown as import('stream/web').ReadableStream);
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502);
        res.end();
      });
      res.on('close', () => {
        nodeStream.destroy();
      });
      nodeStream.pipe(res);
    } catch (err) {
      if (!res.headersSent) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Stream proxy error' });
      }
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`AuraDTH server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Fatal server error:', err);
  process.exit(1);
});
