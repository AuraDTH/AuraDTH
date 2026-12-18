import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChannelDirectory,
  buildChannelRoutePath,
  extractDisplayNames,
  filterChannels,
  formatChannelNumber,
  getAvailableCategoriesForFilter,
  getAvailableLanguagesForCountry,
  normalizeLanguageCode,
  normalizeLanguageName,
  parseChannelRoutePath,
  rewriteM3u8Playlist,
  stepChannelIndex,
} from './iptvData';
import { formatVideoQuality, formatViewerCount, toOdiaDigits } from '../i18n/translations';
import type { RawChannel, RawCountry, RawFeed, RawLanguage, RawStream } from '../types/iptv';

test('normalizes Oriya (ori / ory) to Odia everywhere', () => {
  assert.equal(normalizeLanguageCode('ori'), 'ori');
  assert.equal(normalizeLanguageCode('ory'), 'ori');
  assert.equal(normalizeLanguageName('ori', 'Oriya (macrolanguage)'), 'Odia');
  assert.equal(normalizeLanguageName('ory', 'Odia'), 'Odia');
  assert.equal(normalizeLanguageName('ort', 'Adivasi Oriya'), 'Adivasi Odia');
});

test('excludes XXX category and sorts India first / Odia first alphabetically', () => {
  const dir = buildChannelDirectory(
    [
      { id: 'Adult.us', name: 'Adult XXX', country: 'US', categories: ['xxx'] },
      { id: 'BBC.uk', name: 'BBC World', country: 'GB', categories: ['news'] },
      { id: 'ZDF.de', name: 'ZDF', country: 'DE', categories: ['general'] },
      { id: 'OTV.in', name: 'Odisha TV', alt_names: ['ଓଡ଼ିଶା ଟିଭି'], country: 'IN', categories: ['news'] },
      { id: 'ABP.in', name: 'ABP News', country: 'IN', categories: ['news'] },
      { id: 'OfflineTamil.in', name: 'Offline Tamil', country: 'IN', categories: ['music'] },
    ],
    [
      { channel: 'Adult.us', feed: null, title: 'Adult', url: 'https://adult.test/1.m3u8' },
      { channel: 'BBC.uk', feed: null, title: 'BBC', url: 'https://bbc.test/1.m3u8' },
      { channel: 'ZDF.de', feed: null, title: 'ZDF', url: 'https://zdf.test/1.m3u8' },
      { channel: 'OTV.in', feed: null, title: 'OTV', url: 'https://otv.test/1.m3u8' },
      { channel: 'ABP.in', feed: null, title: 'ABP', url: 'https://abp.test/1.m3u8' },
    ],
    [
      { channel: 'OTV.in', id: 'SD', name: 'SD', languages: ['ori'] },
      { channel: 'ABP.in', id: 'HD', name: 'HD', languages: ['hin'] },
      { channel: 'BBC.uk', id: 'HD', name: 'HD', languages: ['eng'] },
      { channel: 'ZDF.de', id: 'HD', name: 'HD', languages: ['deu'] },
      { channel: 'OfflineTamil.in', id: 'SD', name: 'SD', languages: ['tam'] },
    ],
    [],
    [
      { code: 'ori', name: 'Oriya (macrolanguage)' },
      { code: 'hin', name: 'Hindi' },
      { code: 'eng', name: 'English' },
      { code: 'deu', name: 'German' },
      { code: 'tam', name: 'Tamil' },
    ],
    [
      { code: 'DE', name: 'Germany', languages: ['deu'], flag: '🇩🇪' },
      { code: 'GB', name: 'United Kingdom', languages: ['eng'], flag: '🇬🇧' },
      { code: 'IN', name: 'India', languages: ['ori', 'hin', 'tam'], flag: '🇮🇳' },
      { code: 'US', name: 'United States', languages: ['eng'], flag: '🇺🇸' },
    ],
    [
      { id: 'xxx', name: 'XXX' },
      { id: 'news', name: 'News' },
      { id: 'general', name: 'General' },
    ]
  );

  // XXX channel & category are completely excluded
  assert.equal(dir.channels.some((c) => c.id === 'Adult.us'), false);
  assert.equal(dir.categories.some((c) => c.id === 'xxx'), false);

  // India is first, remaining countries alphabetical (Germany, United Kingdom)
  assert.deepEqual(
    dir.countries.map((c) => c.code),
    ['IN', 'DE', 'GB']
  );

  // Country-scoped available languages for IN: only Odia and Hindi (Tamil has 0 available streams!), Odia 1st then alphabetical
  const indiaLangs = getAvailableLanguagesForCountry(dir.channels, 'IN', dir.languages);
  assert.deepEqual(
    indiaLangs.map((l) => l.name),
    ['Odia', 'Hindi']
  );

  // Category scoping: Odia in India only has available 'news' (1), not 'music' (offline) or 'general' (Germany)
  const odiaCats = getAvailableCategoriesForFilter(dir.channels, 'IN', 'ori', dir.categories);
  assert.deepEqual(
    odiaCats.map((c) => ({ id: c.id, count: c.channelCount })),
    [{ id: 'news', count: 1 }]
  );
});

test('builds and parses /country/language/channel and /embed routes', () => {
  const dir = buildChannelDirectory(
    [{ id: 'Kalinga.in', name: 'Kalinga TV', country: 'IN', categories: ['news'] }],
    [{ channel: 'Kalinga.in', feed: null, title: 'Kalinga', url: 'https://k.test/1.m3u8' }],
    [{ channel: 'Kalinga.in', id: 'HD', name: 'HD', languages: ['ori'] }],
    [],
    [{ code: 'ori', name: 'Oriya (macrolanguage)' }],
    [{ code: 'IN', name: 'India', languages: ['ori'], flag: '🇮🇳' }],
    []
  );

  const ch = dir.channels[0];
  assert.equal(buildChannelRoutePath(ch, false), '/india/odia/kalinga-tv');
  assert.equal(buildChannelRoutePath(ch, true), '/embed/india/odia/kalinga-tv');

  assert.deepEqual(parseChannelRoutePath('/india/odia/kalinga-tv'), {
    isEmbed: false,
    countrySlug: 'india',
    languageSlug: 'odia',
    channelSlug: 'kalinga-tv',
  });
  assert.deepEqual(parseChannelRoutePath('/embed/india/odia/kalinga-tv'), {
    isEmbed: true,
    countrySlug: 'india',
    languageSlug: 'odia',
    channelSlug: 'kalinga-tv',
  });
});

test('formats Odia digits and replaces p with ପି in video quality', () => {
  assert.equal(toOdiaDigits('2026'), '୨୦୨୬');
  assert.equal(formatVideoQuality('1080p', 'or'), '୧୦୮୦ପି');
  assert.equal(formatVideoQuality('720p', 'or'), '୭୨୦ପି');
  assert.equal(formatVideoQuality('576p', 'en'), '576p');
});

test('formats compact viewer counts with K in English and ହ in Odia', () => {
  assert.equal(formatViewerCount(1, 'en'), '1');
  assert.equal(formatViewerCount(1, 'or'), '୧');
  assert.equal(formatViewerCount(999, 'en'), '999');
  assert.equal(formatViewerCount(999, 'or'), '୯୯୯');
  assert.equal(formatViewerCount(1000, 'en'), '1K');
  assert.equal(formatViewerCount(1000, 'or'), '୧ହ');
  assert.equal(formatViewerCount(1100, 'en'), '1.1K');
  assert.equal(formatViewerCount(1100, 'or'), '୧.୧ହ');
  assert.equal(formatViewerCount(2540, 'en'), '2.5K');
  assert.equal(formatViewerCount(2540, 'or'), '୨.୫ହ');
});

test('extracts English and native script names accurately', () => {
  const telugu = extractDisplayNames('6TV Telangana', ['6TV తెలంగాణ']);
  assert.equal(telugu.englishName, '6TV Telangana');
  assert.equal(telugu.nativeName, '6TV తెలంగాణ');

  const odiaPrimary = extractDisplayNames('ଓଟିଭି', ['OTV', 'Odisha TV']);
  assert.equal(odiaPrimary.englishName, 'OTV');
  assert.equal(odiaPrimary.nativeName, 'ଓଟିଭି');
});

test('filters by custom country list, Odia language, availability, and native search', () => {
  const dir = buildChannelDirectory(
    [
      { id: 'A.in', name: 'Kanak News', alt_names: ['କନକ ନ୍ୟୁଜ୍'], country: 'IN', categories: ['news'] },
      { id: 'B.uk', name: 'BBC World', alt_names: [], country: 'GB', categories: ['news'] },
      { id: 'C.in', name: 'Silent India', alt_names: [], country: 'IN', categories: ['music'] },
    ],
    [
      { channel: 'A.in', feed: null, title: 'Kanak Live', url: 'https://a.test/1.m3u8' },
      { channel: 'B.uk', feed: null, title: 'BBC Live', url: 'https://b.test/1.m3u8' },
    ],
    [
      { channel: 'A.in', id: 'SD', name: 'SD', languages: ['ori'] },
      { channel: 'B.uk', id: 'HD', name: 'HD', languages: ['eng'] },
      { channel: 'C.in', id: 'SD', name: 'SD', languages: ['hin'] },
    ],
    [],
    [{ code: 'ori', name: 'Oriya (macrolanguage)' }],
    [
      { code: 'IN', name: 'India', languages: ['ori', 'hin'], flag: '🇮🇳' },
      { code: 'GB', name: 'United Kingdom', languages: ['eng'], flag: '🇬🇧' },
    ],
    []
  );

  const customFiltered = filterChannels(dir.channels, { country: 'IN,GB', availability: 'available' });
  assert.equal(customFiltered.length, 2);

  const odiaFiltered = filterChannels(dir.channels, { language: 'ory' });
  assert.equal(odiaFiltered.length, 1);
  assert.equal(odiaFiltered[0].id, 'A.in');

  const nativeSearch = filterChannels(dir.channels, { searchQuery: 'କନକ' });
  assert.equal(nativeSearch.length, 1);
  assert.equal(nativeSearch[0].name, 'Kanak News');
});

test('zaps channels skipping unavailable entries and formats channel numbers', () => {
  assert.equal(formatChannelNumber(4), '004');
  assert.equal(formatChannelNumber(1024), '1024');

  const dir = buildChannelDirectory(
    [
      { id: '1', name: 'Alpha', country: 'US' },
      { id: '2', name: 'Beta', country: 'US' },
      { id: '3', name: 'Gamma', country: 'US' },
    ],
    [
      { channel: '1', feed: null, title: 'Alpha', url: 'https://1.m3u8' },
      { channel: '3', feed: null, title: 'Gamma', url: 'https://3.m3u8' },
    ],
    [],
    [],
    [],
    [],
    []
  );

  const next = stepChannelIndex(dir.channels, '1', 1, true);
  assert.equal(next?.id, '3');

  const wrapPrev = stepChannelIndex(dir.channels, '1', -1, true);
  assert.equal(wrapPrev?.id, '3');
});

test('rewrites relative, root-relative, and tag URI M3U8 paths for CORS proxy', () => {
  const m3u8 = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    '#EXT-X-KEY:METHOD=AES-128,URI="keys/enc.key"',
    '#EXT-X-STREAM-INF:BANDWIDTH=1200000',
    '720p/index.m3u8',
  ].join('\n');

  const rewritten = rewriteM3u8Playlist(
    m3u8,
    'https://stream.example.com/live/master.m3u8',
    '/api/proxy/stream'
  );

  assert.ok(
    rewritten.includes(
      'URI="/api/proxy/stream?url=' + encodeURIComponent('https://stream.example.com/live/keys/enc.key') + '"'
    )
  );
  assert.ok(
    rewritten.includes(
      '/api/proxy/stream?url=' + encodeURIComponent('https://stream.example.com/live/720p/index.m3u8')
    )
  );
});

test('fetchApiJsonOrFallback recovers from 404 or HTML SPA fallback responses', async () => {
  const { fetchApiJsonOrFallback } = await import('./clientIptvFallback');
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    const htmlFallback = await fetchApiJsonOrFallback('/api/iptv/channels', async () => ({
      ok: true,
    }));
    assert.deepEqual(htmlFallback, { ok: true });

    globalThis.fetch = async () =>
      new Response('Not found', {
        status: 404,
        headers: { 'content-type': 'application/json' },
      });
    const statusFallback = await fetchApiJsonOrFallback('/api/iptv/meta', async () => ({
      recovered: 42,
    }));
    assert.deepEqual(statusFallback, { recovered: 42 });
  } finally {
    globalThis.fetch = origFetch;
  }
});
