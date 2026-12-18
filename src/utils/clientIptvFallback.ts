import type {
  AvailabilityFilter,
  CategoryMeta,
  ChannelRecord,
  ChannelsResponse,
  CountryMeta,
  LanguageMeta,
  MetaResponse,
  RawCategory,
  RawChannel,
  RawCountry,
  RawFeed,
  RawLanguage,
  RawLogo,
  RawStream,
} from '../types/iptv';
import {
  buildChannelDirectory,
  buildChannelRoutePath,
  filterChannels,
  getAvailableCategoriesForFilter,
  getAvailableLanguagesForCountry,
  slugify,
} from './iptvData';

const IPTV_API_BASE = 'https://iptv-org.github.io/api';
const CACHE_TTL_MS = 30 * 60 * 1000;

interface ClientDirectory {
  channels: ChannelRecord[];
  channelByRoute: Map<string, ChannelRecord>;
  countries: CountryMeta[];
  languages: LanguageMeta[];
  categories: CategoryMeta[];
  totalStreams: number;
  updatedAt: string;
  fetchedAt: number;
}

let clientDirCache: ClientDirectory | null = null;
let clientDirPending: Promise<ClientDirectory> | null = null;

async function fetchIptvJson<T>(file: string): Promise<T> {
  const res = await fetch(`${IPTV_API_BASE}/${file}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${file}: ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function getClientDirectory(forceRefresh = false): Promise<ClientDirectory> {
  if (!forceRefresh && clientDirCache && Date.now() - clientDirCache.fetchedAt < CACHE_TTL_MS) {
    return clientDirCache;
  }
  if (clientDirPending) {
    return clientDirPending;
  }

  clientDirPending = (async () => {
    try {
      const [channels, streams, feeds, logos, languages, countries, categories] = await Promise.all([
        fetchIptvJson<RawChannel[]>('channels.json'),
        fetchIptvJson<RawStream[]>('streams.json'),
        fetchIptvJson<RawFeed[]>('feeds.json'),
        fetchIptvJson<RawLogo[]>('logos.json'),
        fetchIptvJson<RawLanguage[]>('languages.json'),
        fetchIptvJson<RawCountry[]>('countries.json'),
        fetchIptvJson<RawCategory[]>('categories.json'),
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

      const channelByRoute = new Map<string, ChannelRecord>();
      for (const ch of built.channels) {
        const route = buildChannelRoutePath(ch, false);
        if (!channelByRoute.has(route)) channelByRoute.set(route, ch);
        const countryKey = `/${slugify(ch.countryName || ch.country)}/${slugify(ch.name)}`;
        if (!channelByRoute.has(countryKey)) channelByRoute.set(countryKey, ch);
      }

      const dir: ClientDirectory = {
        ...built,
        channelByRoute,
        updatedAt: new Date().toISOString(),
        fetchedAt: Date.now(),
      };
      clientDirCache = dir;
      return dir;
    } finally {
      clientDirPending = null;
    }
  })();

  return clientDirPending;
}

export async function fetchApiJsonOrFallback<T>(
  url: string,
  fallback: () => Promise<T>
): Promise<T> {
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && ct.includes('application/json')) {
      return (await res.json()) as T;
    }
  } catch {
    // Fall back to direct IPTV-org directory fetch
  }
  return fallback();
}

export async function getClientMetaFallback(
  country: string,
  language: string
): Promise<MetaResponse> {
  const dir = await getClientDirectory(false);
  const totalAvailable = dir.channels.filter((c) => c.isAvailable).length;
  return {
    countries: dir.countries,
    languages: getAvailableLanguagesForCountry(dir.channels, country, dir.languages),
    categories: getAvailableCategoriesForFilter(dir.channels, country, language, dir.categories),
    totalChannels: dir.channels.length,
    totalAvailable,
    totalStreams: dir.totalStreams,
    updatedAt: dir.updatedAt,
  };
}

export async function getClientChannelsFallback(opts: {
  country: string;
  language: string;
  category: string;
  availability: AvailabilityFilter;
  favoritesOnly: boolean;
  favoriteIds?: Set<string>;
  searchQuery: string;
  offset: number;
  limit: number;
}): Promise<ChannelsResponse> {
  const dir = await getClientDirectory(false);
  const filtered = filterChannels(dir.channels, opts);
  const availableCount = filtered.filter((c) => c.isAvailable).length;
  const unavailableCount = filtered.length - availableCount;
  const slice = filtered.slice(opts.offset, opts.offset + opts.limit);
  return {
    channels: slice,
    total: filtered.length,
    availableCount,
    unavailableCount,
    hasMore: opts.offset + slice.length < filtered.length,
    source: 'iptv-org',
  };
}

export async function resolveChannelClientFallback(
  countrySlug: string,
  languageSlug: string,
  channelSlug: string
): Promise<{ channel: ChannelRecord } | null> {
  const dir = await getClientDirectory(false);
  const fullKey = `/${slugify(countrySlug)}/${slugify(languageSlug)}/${slugify(channelSlug)}`;
  let found = dir.channelByRoute.get(fullKey);
  if (!found && countrySlug) {
    found = dir.channelByRoute.get(`/${slugify(countrySlug)}/${slugify(channelSlug)}`);
  }
  if (!found) {
    found = dir.channels.find(
      (c) =>
        slugify(c.name) === slugify(channelSlug) &&
        (!countrySlug ||
          slugify(c.countryName) === slugify(countrySlug) ||
          c.country.toLowerCase() === slugify(countrySlug))
    );
  }
  if (!found) {
    found = dir.channels.find((c) => slugify(c.name) === slugify(channelSlug));
  }
  return found ? { channel: found } : null;
}
