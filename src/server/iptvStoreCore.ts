import type {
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
} from '../types/iptv';

const IPTV_API_BASE = 'https://iptv-org.github.io/api';
const CACHE_TTL_MS = 30 * 60 * 1000;

export interface CachedDirectory {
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

export interface IptvDataHelpers {
  buildChannelDirectory: (
    rawChannels: RawChannel[],
    rawStreams: RawStream[],
    rawFeeds: RawFeed[],
    rawLogos: RawLogo[],
    rawLanguages: RawLanguage[],
    rawCountries: RawCountry[],
    rawCategories: RawCategory[]
  ) => {
    channels: ChannelRecord[];
    countries: CountryMeta[];
    languages: LanguageMeta[];
    categories: CategoryMeta[];
    totalStreams: number;
  };
  buildChannelRoutePath: (channel: ChannelRecord, isEmbed?: boolean) => string;
  slugify: (input: string) => string;
}

export function isSafeExternalUrl(rawUrl: string): URL | null {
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

export function createIptvStore(helpers: IptvDataHelpers) {
  const { buildChannelDirectory, buildChannelRoutePath, slugify } = helpers;

  let cachedDirectory: CachedDirectory | null = null;
  let pendingDirectoryPromise: Promise<CachedDirectory> | null = null;

  function hasCachedDirectory(): boolean {
    return Boolean(cachedDirectory);
  }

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
        Accept: 'application/json',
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

  function resolveChannelFromDirectory(
    dir: CachedDirectory,
    countrySlug: string,
    languageSlug: string,
    channelSlug: string
  ): ChannelRecord | undefined {
    if (!channelSlug) return undefined;
    const fullKey = `/${countrySlug}/${languageSlug}/${channelSlug}`;
    let found = dir.channelByRoute.get(fullKey);
    if (!found && countrySlug) {
      found = dir.channelByRoute.get(`/${countrySlug}/${channelSlug}`);
    }
    if (!found) {
      found = dir.channels.find(
        (c) =>
          slugify(c.name) === channelSlug &&
          (!countrySlug ||
            slugify(c.countryName) === countrySlug ||
            c.country.toLowerCase() === countrySlug)
      );
    }
    if (!found) {
      found = dir.channels.find((c) => slugify(c.name) === channelSlug);
    }
    return found;
  }

  return {
    hasCachedDirectory,
    getDirectory,
    resolveChannelFromDirectory,
  };
}
