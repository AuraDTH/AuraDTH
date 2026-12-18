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
  StreamEntry,
} from '../types/iptv';

/**
 * Unifies ISO 639-3 Oriya ('ori') and Odia ('ory') into canonical 'ori'
 * so all Odia channels appear together regardless of upstream feed tagging.
 */
export function normalizeLanguageCode(code: string): string {
  const lower = (code || '').trim().toLowerCase();
  if (lower === 'ory' || lower === 'ori') {
    return 'ori';
  }
  return lower;
}

/**
 * Converts any "Oriya" naming (e.g. "Oriya (macrolanguage)") to "Odia".
 */
export function normalizeLanguageName(code: string, rawName?: string): string {
  const normalizedCode = normalizeLanguageCode(code);
  if (normalizedCode === 'ori') {
    return 'Odia';
  }
  const cleanName = (rawName || '').trim();
  if (!cleanName) {
    return normalizedCode.toUpperCase();
  }
  if (/oriya/i.test(cleanName)) {
    return cleanName.replace(/oriya/gi, 'Odia').replace(/\s*\(macrolanguage\)/i, '').trim();
  }
  return cleanName.replace(/\s*\(macrolanguage\)/i, '').trim();
}

/**
 * Detects whether a string contains non-Latin script characters
 * (Indic, Arabic, Cyrillic, CJK, Thai, Greek, etc.).
 */
export function hasNonLatinScript(text: string): boolean {
  if (!text) return false;
  return /[^\u0000-\u024F\u1E00-\u1EFF\s\d!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/.test(text);
}

/**
 * Extracts English display name and native-script name when available.
 */
export function extractDisplayNames(
  name: string,
  altNames: string[] = []
): { englishName: string; nativeName: string | null } {
  const cleanName = (name || '').trim();
  const cleanAlts = altNames.map((a) => (a || '').trim()).filter(Boolean);

  const nameIsNonLatin = hasNonLatinScript(cleanName);
  if (!nameIsNonLatin) {
    const nativeAlt = cleanAlts.find((alt) => hasNonLatinScript(alt)) || null;
    return {
      englishName: cleanName,
      nativeName: nativeAlt,
    };
  }

  const latinAlt = cleanAlts.find((alt) => !hasNonLatinScript(alt)) || null;
  if (latinAlt) {
    return {
      englishName: latinAlt,
      nativeName: cleanName,
    };
  }

  return {
    englishName: cleanName,
    nativeName: null,
  };
}

export function formatChannelNumber(num: number): string {
  const safe = Math.max(1, Math.floor(num));
  return String(safe).padStart(3, '0');
}

export function slugify(text: string): string {
  return (text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'channel';
}

export function buildChannelRoutePath(channel: ChannelRecord, isEmbed = false): string {
  const countrySlug = slugify(channel.countryName || channel.country || 'global');
  const primaryLang =
    channel.languages.includes('ori')
      ? 'odia'
      : slugify(channel.languageNames[0] || 'live');
  const channelSlug = slugify(channel.name);
  const base = `/${countrySlug}/${primaryLang}/${channelSlug}`;
  return isEmbed ? `/embed${base}` : base;
}

export interface ParsedChannelRoute {
  isEmbed: boolean;
  countrySlug: string | null;
  languageSlug: string | null;
  channelSlug: string | null;
}

export function parseChannelRoutePath(pathname: string): ParsedChannelRoute {
  const clean = (pathname || '/').replace(/^\/+|\/+$/g, '');
  if (!clean) {
    return { isEmbed: false, countrySlug: null, languageSlug: null, channelSlug: null };
  }
  const parts = clean.split('/').filter(Boolean);
  if (parts[0] === 'embed') {
    return {
      isEmbed: true,
      countrySlug: parts[1] || null,
      languageSlug: parts[2] || null,
      channelSlug: parts[3] || null,
    };
  }
  return {
    isEmbed: false,
    countrySlug: parts[0] || null,
    languageSlug: parts[1] || null,
    channelSlug: parts[2] || null,
  };
}

/**
 * Sorts countries with India ('IN') first, then alphabetically by name.
 */
export function sortCountriesIndiaFirst(countries: CountryMeta[]): CountryMeta[] {
  return [...countries].sort((a, b) => {
    if (a.code === 'IN' && b.code !== 'IN') return -1;
    if (b.code === 'IN' && a.code !== 'IN') return 1;
    return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
  });
}

/**
 * Sorts languages with Odia ('ori') first, then alphabetically by name.
 */
export function sortLanguagesOdiaFirst(languages: LanguageMeta[]): LanguageMeta[] {
  return [...languages].sort((a, b) => {
    if (a.code === 'ori' && b.code !== 'ori') return -1;
    if (b.code === 'ori' && a.code !== 'ori') return 1;
    return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
  });
}

/**
 * Computes only available languages for a given country selection,
 * sorted with Odia first and then alphabetically.
 */
export function getAvailableLanguagesForCountry(
  channels: ChannelRecord[],
  country: string,
  allLanguages: LanguageMeta[]
): LanguageMeta[] {
  const langNameLookup = new Map<string, string>();
  for (const l of allLanguages) {
    langNameLookup.set(l.code, l.name);
  }
  langNameLookup.set('ori', 'Odia');

  const countrySet =
    country && country !== 'ALL'
      ? new Set(
          country
            .split(',')
            .map((c) => c.trim().toUpperCase())
            .filter(Boolean)
        )
      : null;

  const stats = new Map<string, { total: number; available: number }>();

  for (const ch of channels) {
    if (countrySet && !countrySet.has(ch.country)) continue;
    if (!ch.isAvailable) continue;
    for (const code of ch.languages) {
      const existing = stats.get(code) || { total: 0, available: 0 };
      existing.total += 1;
      existing.available += 1;
      stats.set(code, existing);
    }
  }

  const list: LanguageMeta[] = [];
  for (const [code, s] of stats.entries()) {
    if (s.available <= 0) continue;
    list.push({
      code,
      name: langNameLookup.get(code) || normalizeLanguageName(code),
      channelCount: s.total,
      availableCount: s.available,
    });
  }

  return sortLanguagesOdiaFirst(list);
}

/**
 * Computes only categories that have available channels for the given
 * country and language selection, sorted alphabetically.
 */
export function getAvailableCategoriesForFilter(
  channels: ChannelRecord[],
  country: string,
  language: string,
  allCategories: CategoryMeta[]
): CategoryMeta[] {
  const catNameLookup = new Map<string, string>();
  for (const cat of allCategories) {
    catNameLookup.set(cat.id.toLowerCase(), cat.name);
  }

  const countrySet =
    country && country !== 'ALL'
      ? new Set(
          country
            .split(',')
            .map((c) => c.trim().toUpperCase())
            .filter(Boolean)
        )
      : null;

  const normLang = language && language !== 'ALL' ? normalizeLanguageCode(language) : null;
  const counts = new Map<string, number>();

  for (const ch of channels) {
    if (!ch.isAvailable) continue;
    if (countrySet && !countrySet.has(ch.country)) continue;
    if (normLang && !ch.languages.includes(normLang)) continue;

    for (const rawCat of ch.categories) {
      const catId = rawCat.trim().toLowerCase();
      if (!catId || catId === 'xxx') continue;
      counts.set(catId, (counts.get(catId) || 0) + 1);
    }
  }

  const list: CategoryMeta[] = [];
  for (const [id, channelCount] of counts.entries()) {
    if (channelCount <= 0) continue;
    list.push({
      id,
      name: catNameLookup.get(id) || id.charAt(0).toUpperCase() + id.slice(1),
      channelCount,
    });
  }

  return list.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

export interface DirectoryBuildResult {
  channels: ChannelRecord[];
  countries: CountryMeta[];
  languages: LanguageMeta[];
  categories: CategoryMeta[];
  totalStreams: number;
}

export function buildChannelDirectory(
  rawChannels: RawChannel[],
  rawStreams: RawStream[],
  rawFeeds: RawFeed[],
  rawLogos: RawLogo[],
  rawLanguages: RawLanguage[],
  rawCountries: RawCountry[],
  rawCategories: RawCategory[]
): DirectoryBuildResult {
  const countryMap = new Map<string, RawCountry>();
  for (const c of rawCountries) {
    if (c.code) {
      countryMap.set(c.code.toUpperCase(), c);
    }
  }

  const languageNameMap = new Map<string, string>();
  for (const l of rawLanguages) {
    if (l.code) {
      const normCode = normalizeLanguageCode(l.code);
      if (!languageNameMap.has(normCode)) {
        languageNameMap.set(normCode, normalizeLanguageName(l.code, l.name));
      }
    }
  }
  languageNameMap.set('ori', 'Odia');

  const categoryNameMap = new Map<string, string>();
  for (const cat of rawCategories) {
    if (cat.id && cat.id.toLowerCase() !== 'xxx') {
      categoryNameMap.set(cat.id.toLowerCase(), cat.name);
    }
  }

  const logoMap = new Map<string, string>();
  for (const logo of rawLogos) {
    if (!logo.channel || !logo.url) continue;
    const existing = logoMap.get(logo.channel);
    if (!existing || logo.in_use) {
      logoMap.set(logo.channel, logo.url);
    }
  }

  const channelLanguagesMap = new Map<string, Set<string>>();
  for (const feed of rawFeeds) {
    if (!feed.channel || !Array.isArray(feed.languages)) continue;
    let langSet = channelLanguagesMap.get(feed.channel);
    if (!langSet) {
      langSet = new Set<string>();
      channelLanguagesMap.set(feed.channel, langSet);
    }
    for (const lang of feed.languages) {
      const norm = normalizeLanguageCode(lang);
      if (norm) langSet.add(norm);
    }
  }

  const blockedChannelIds = new Set<string>();
  for (const ch of rawChannels) {
    const cats = (ch.categories || []).map((c) => c.toLowerCase());
    if (ch.is_nsfw || cats.includes('xxx')) {
      blockedChannelIds.add(ch.id);
    }
  }

  const streamsByChannel = new Map<string, StreamEntry[]>();
  const orphanStreams: RawStream[] = [];
  let streamCounter = 0;

  for (const s of rawStreams) {
    if (!s.url) continue;
    if (s.channel && blockedChannelIds.has(s.channel)) continue;
    streamCounter += 1;
    const entry: StreamEntry = {
      id: `stm_${streamCounter}`,
      title: (s.title || '').trim() || 'Live Stream',
      url: s.url.trim(),
      feed: s.feed || null,
      quality: s.quality || null,
      labels: Array.isArray(s.labels) ? s.labels : [],
      userAgent: s.user_agent || null,
      referrer: s.referrer || null,
    };

    if (s.channel) {
      const list = streamsByChannel.get(s.channel);
      if (list) {
        list.push(entry);
      } else {
        streamsByChannel.set(s.channel, [entry]);
      }
    } else if (s.title) {
      orphanStreams.push(s);
    }
  }

  const channels: ChannelRecord[] = [];
  const countryStats = new Map<string, { total: number; available: number }>();
  const languageStats = new Map<string, { total: number; available: number }>();
  const categoryStats = new Map<string, number>();

  const prebuilt: Omit<ChannelRecord, 'channelNumber'>[] = [];

  for (const ch of rawChannels) {
    if (!ch.id || !ch.name || ch.is_nsfw) continue;
    const rawCats = (ch.categories || []).map((c) => c.toLowerCase());
    if (rawCats.includes('xxx')) continue;

    const countryCode = (ch.country || 'INTL').toUpperCase();
    const countryInfo = countryMap.get(countryCode);
    const streams = streamsByChannel.get(ch.id) || [];
    const isClosed = Boolean(ch.closed);
    const isAvailable = streams.length > 0 && !isClosed;

    const { englishName, nativeName } = extractDisplayNames(ch.name, ch.alt_names || []);

    const langSet = channelLanguagesMap.get(ch.id);
    const languages = langSet ? Array.from(langSet) : [];
    const languageNames = languages.map(
      (code) => languageNameMap.get(code) || normalizeLanguageName(code)
    );

    const categories = rawCats.filter((c) => c !== 'xxx');

    prebuilt.push({
      id: ch.id,
      name: englishName,
      nativeName,
      altNames: (ch.alt_names || []).filter(Boolean),
      country: countryCode,
      countryName: countryInfo?.name || countryCode,
      countryFlag: countryInfo?.flag || '🌐',
      categories,
      languages,
      languageNames,
      network: ch.network || null,
      website: ch.website || null,
      logo: logoMap.get(ch.id) || null,
      isClosed,
      isAvailable,
      streams,
    });
  }

  const orphanGroups = new Map<string, StreamEntry[]>();
  let orphanCounter = 0;
  for (const os of orphanStreams) {
    orphanCounter += 1;
    const key = os.title.trim();
    const entry: StreamEntry = {
      id: `ostm_${orphanCounter}`,
      title: os.title.trim(),
      url: os.url.trim(),
      feed: os.feed || null,
      quality: os.quality || null,
      labels: Array.isArray(os.labels) ? os.labels : [],
      userAgent: os.user_agent || null,
      referrer: os.referrer || null,
    };
    const existing = orphanGroups.get(key);
    if (existing) {
      existing.push(entry);
    } else {
      orphanGroups.set(key, [entry]);
    }
  }

  let orphanChannelIdx = 0;
  for (const [title, streams] of orphanGroups.entries()) {
    orphanChannelIdx += 1;
    const { englishName, nativeName } = extractDisplayNames(title, []);
    prebuilt.push({
      id: `community.${orphanChannelIdx}`,
      name: englishName,
      nativeName,
      altNames: [],
      country: 'INTL',
      countryName: 'International / Uncategorized',
      countryFlag: '🌐',
      categories: ['general'],
      languages: [],
      languageNames: [],
      network: 'Community Feed',
      website: null,
      logo: null,
      isClosed: false,
      isAvailable: true,
      streams,
    });
  }

  prebuilt.sort((a, b) => {
    if (a.isAvailable !== b.isAvailable) {
      return a.isAvailable ? -1 : 1;
    }
    return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
  });

  prebuilt.forEach((item, idx) => {
    const rec: ChannelRecord = {
      ...item,
      channelNumber: idx + 1,
    };
    channels.push(rec);

    const cs = countryStats.get(rec.country) || { total: 0, available: 0 };
    cs.total += 1;
    if (rec.isAvailable) cs.available += 1;
    countryStats.set(rec.country, cs);

    for (const lang of rec.languages) {
      const ls = languageStats.get(lang) || { total: 0, available: 0 };
      ls.total += 1;
      if (rec.isAvailable) ls.available += 1;
      languageStats.set(lang, ls);
    }

    for (const cat of rec.categories) {
      if (cat === 'xxx') continue;
      categoryStats.set(cat, (categoryStats.get(cat) || 0) + 1);
    }
  });

  const countriesRaw: CountryMeta[] = [];
  for (const [code, stats] of countryStats.entries()) {
    const info = countryMap.get(code);
    countriesRaw.push({
      code,
      name: info?.name || (code === 'INTL' ? 'International / Community' : code),
      flag: info?.flag || '🌐',
      languages: (info?.languages || []).map(normalizeLanguageCode),
      totalChannels: stats.total,
      availableChannels: stats.available,
    });
  }
  const countries = sortCountriesIndiaFirst(countriesRaw);

  const languagesRaw: LanguageMeta[] = [];
  for (const [code, stats] of languageStats.entries()) {
    if (stats.available <= 0) continue;
    languagesRaw.push({
      code,
      name: languageNameMap.get(code) || normalizeLanguageName(code),
      channelCount: stats.total,
      availableCount: stats.available,
    });
  }
  const languages = sortLanguagesOdiaFirst(languagesRaw);

  const categories: CategoryMeta[] = [];
  for (const [id, count] of categoryStats.entries()) {
    if (id === 'xxx') continue;
    categories.push({
      id,
      name: categoryNameMap.get(id) || id.charAt(0).toUpperCase() + id.slice(1),
      channelCount: count,
    });
  }
  categories.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

  return {
    channels,
    countries,
    languages,
    categories,
    totalStreams: streamCounter,
  };
}

export interface FilterChannelsOptions {
  country?: string;
  language?: string;
  category?: string;
  availability?: AvailabilityFilter;
  favoritesOnly?: boolean;
  favoriteIds?: Set<string>;
  searchQuery?: string;
}

export function filterChannels(
  channels: ChannelRecord[],
  options: FilterChannelsOptions
): ChannelRecord[] {
  const {
    country = 'ALL',
    language = 'ALL',
    category = 'ALL',
    availability = 'all',
    favoritesOnly = false,
    favoriteIds,
    searchQuery = '',
  } = options;

  const countrySet =
    country && country !== 'ALL'
      ? new Set(
          country
            .split(',')
            .map((c) => c.trim().toUpperCase())
            .filter(Boolean)
        )
      : null;

  const normLang = language && language !== 'ALL' ? normalizeLanguageCode(language) : null;
  const normCat = category && category !== 'ALL' ? category.trim().toLowerCase() : null;
  const query = searchQuery.trim().toLowerCase();

  return channels.filter((ch) => {
    if (countrySet && !countrySet.has(ch.country)) {
      return false;
    }
    if (normLang && !ch.languages.includes(normLang)) {
      return false;
    }
    if (normCat && !ch.categories.includes(normCat)) {
      return false;
    }
    if (availability === 'available' && !ch.isAvailable) {
      return false;
    }
    if (availability === 'unavailable' && ch.isAvailable) {
      return false;
    }
    if (favoritesOnly && favoriteIds && !favoriteIds.has(ch.id)) {
      return false;
    }
    if (query) {
      const chNum = formatChannelNumber(ch.channelNumber);
      const rawNum = String(ch.channelNumber);
      const matchesBasic =
        ch.name.toLowerCase().includes(query) ||
        (ch.nativeName && ch.nativeName.toLowerCase().includes(query)) ||
        ch.countryName.toLowerCase().includes(query) ||
        (ch.network && ch.network.toLowerCase().includes(query)) ||
        chNum.includes(query) ||
        rawNum === query ||
        ch.altNames.some((alt) => alt.toLowerCase().includes(query)) ||
        ch.languageNames.some((ln) => ln.toLowerCase().includes(query)) ||
        ch.streams.some((s) => s.title.toLowerCase().includes(query));
      if (!matchesBasic) return false;
    }
    return true;
  });
}

export function stepChannelIndex(
  channels: ChannelRecord[],
  currentChannelId: string | null,
  direction: 1 | -1,
  onlyAvailable = true
): ChannelRecord | null {
  const pool = onlyAvailable ? channels.filter((c) => c.isAvailable) : channels;
  if (pool.length === 0) return null;

  if (!currentChannelId) {
    return direction === 1 ? pool[0] : pool[pool.length - 1];
  }

  const idx = pool.findIndex((c) => c.id === currentChannelId);
  if (idx === -1) {
    return direction === 1 ? pool[0] : pool[pool.length - 1];
  }

  const nextIdx = (idx + direction + pool.length) % pool.length;
  return pool[nextIdx];
}

export function rewriteM3u8Playlist(
  manifestText: string,
  baseUrl: string,
  proxyPathPrefix = '/api/proxy/stream',
  extraQueryParams = ''
): string {
  const lines = manifestText.split(/\r?\n/);
  const wrapUrl = (rawUri: string): string => {
    try {
      const resolved = new URL(rawUri, baseUrl).toString();
      const suffix = extraQueryParams ? `&${extraQueryParams}` : '';
      return `${proxyPathPrefix}?url=${encodeURIComponent(resolved)}${suffix}`;
    } catch {
      return rawUri;
    }
  };

  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      if (trimmed.startsWith('#')) {
        if (/URI="([^"]+)"/i.test(line)) {
          return line.replace(/URI="([^"]+)"/gi, (_match, uri) => {
            return `URI="${wrapUrl(uri)}"`;
          });
        }
        return line;
      }

      return wrapUrl(trimmed);
    })
    .join('\n');
}
