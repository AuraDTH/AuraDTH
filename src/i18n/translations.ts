export type UiLang = 'en' | 'or';

const ODIA_DIGITS = ['୦', '୧', '୨', '୩', '୪', '୫', '୬', '୭', '୮', '୯'];

export function toOdiaDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => ODIA_DIGITS[Number(d)] ?? d);
}

export function formatUiNumber(num: number, lang: UiLang): string {
  const formatted = num.toLocaleString('en-US');
  return lang === 'or' ? toOdiaDigits(formatted) : formatted;
}

export function formatChannelNum(num: number, lang: UiLang): string {
  const safe = Math.max(1, Math.floor(num));
  const padded = String(safe).padStart(3, '0');
  return lang === 'or' ? toOdiaDigits(padded) : padded;
}

export function formatVideoQuality(quality: string | null | undefined, lang: UiLang): string {
  const q = (quality || '').trim();
  if (!q) return lang === 'or' ? 'ଅଟୋ' : 'Auto';
  if (lang !== 'or') return q;
  // Replace trailing 'p' or 'P' with 'ପି' and convert digits to Odia numerals
  const replaced = q.replace(/(\d+)\s*[pP]\b/g, (_m, digits) => `${toOdiaDigits(digits)}ପି`);
  return toOdiaDigits(replaced);
}

export function formatViewerCount(count: number, lang: UiLang): string {
  const safe = Math.max(0, Math.floor(count));
  if (safe >= 1000) {
    const tenths = Math.floor(safe / 100);
    const whole = Math.floor(tenths / 10);
    const frac = tenths % 10;
    const compactNum = frac === 0 ? `${whole}` : `${whole}.${frac}`;
    return lang === 'or' ? `${toOdiaDigits(compactNum)}ହ` : `${compactNum}K`;
  }
  return formatUiNumber(safe, lang);
}

export interface UiDictionary {
  liveTv: string;
  channelGuide: string;
  favorites: string;
  shortcuts: string;
  embed: string;
  hideGuide: string;
  showGuide: string;
  backToTv: string;
  fullGuide: string;
  guideTitle: string;
  channelsLabel: string;
  available: string;
  unavailable: string;
  all: string;
  searchPlaceholder: string;
  allCountries: string;
  allLanguages: string;
  allCategories: string;
  loadMore: string;
  loading: string;
  noChannelsTitle: string;
  noChannelsDesc: string;
  resetFilters: string;
  streamsCountLabel: (n: number) => string;
  availableStreamsLabel: (n: number) => string;
  streamWord: string;
  live: string;
  tuning: string;
  offline: string;
  watchingCount: (n: number) => string;
  selectChannelTitle: string;
  selectChannelDesc: string;
  unavailableChannelDesc: string;
  closedChannelDesc: string;
  nextAvailableBtn: string;
  streamErrorTitle: string;
  streamErrorDesc: string;
  retryStream: string;
  tryNextStream: (idx: number, total: number) => string;
  testActiveStream: string;
  madeInOdisha: string;
  disclaimer: string;
  embedTitle: string;
  embedDesc: string;
  copyCode: string;
  copied: string;
  close: string;
  done: string;
  channelShort: string;
  languageSwitchLabel: string;
  noStreamBadge: string;
  channelsOnlyTitle: string;
  showChannelsOnlyAria: string;
  showFiltersAria: string;
  shareChannel: string;
  sharedCopied: string;
  swipeUpChannels: string;
  quickPickLabel: string;
  hideWatermark: string;
  showWatermark: string;
}

const EN_DICT: UiDictionary = {
  liveTv: 'Live TV',
  channelGuide: 'Channel Guide',
  favorites: 'Favorites',
  shortcuts: 'Shortcuts',
  embed: 'Embed',
  hideGuide: 'Hide Guide',
  showGuide: 'Show Guide',
  backToTv: 'Back to TV',
  fullGuide: 'Full Guide',
  guideTitle: 'DTH Channel Guide',
  channelsLabel: 'channels',
  available: 'Available',
  unavailable: 'Unavailable',
  all: 'All',
  searchPlaceholder: 'Search channels, native name, or number ( / )',
  allCountries: 'All Countries',
  allLanguages: 'All Languages',
  allCategories: 'All Categories',
  loadMore: 'Load More Channels',
  loading: 'Loading...',
  noChannelsTitle: 'No channels match your filters',
  noChannelsDesc: 'Try clearing your search or switching to All Countries / All Languages.',
  resetFilters: 'Reset Filters',
  streamsCountLabel: (n) => `${n} streams`,
  availableStreamsLabel: (n) => `Available Streams (${n})`,
  streamWord: 'Stream',
  live: 'Live',
  tuning: 'Tuning...',
  offline: 'Offline',
  watchingCount: (n) => `${formatViewerCount(n, 'en')} watching`,
  selectChannelTitle: 'Select a Channel to Watch',
  selectChannelDesc: 'Browse countries, filter by language such as Odia, or press ↑ / ↓ to tune an available channel.',
  unavailableChannelDesc: 'No active stream is currently listed for this channel in IPTV-org.',
  closedChannelDesc: 'This channel is marked as closed in the IPTV-org directory.',
  nextAvailableBtn: 'Tune Next Available Channel',
  streamErrorTitle: 'Unable to Load Stream',
  streamErrorDesc: 'Stream unreachable, geo-restricted, or offline. Try switching to another source.',
  retryStream: 'Retry Stream',
  tryNextStream: (idx, total) => `Try Stream ${idx} of ${total}`,
  testActiveStream: 'Test Active Stream',
  madeInOdisha: 'Made In Odisha',
  disclaimer:
    'AuraDTH does not host any of the listed channels. All IPTV streams are sourced from iptv-org and are publicly available on the internet.',
  embedTitle: 'Embed Channel Player',
  embedDesc: 'Copy this responsive iframe snippet to embed this live channel player on any website.',
  copyCode: 'Copy Embed Code',
  copied: 'Copied',
  close: 'Close',
  done: 'Done',
  channelShort: 'CH',
  languageSwitchLabel: 'ଓଡ଼ିଆ',
  noStreamBadge: 'm3u8',
  channelsOnlyTitle: 'Channels',
  showChannelsOnlyAria: 'Show channels only',
  showFiltersAria: 'Show filters and guide',
  shareChannel: 'Share',
  sharedCopied: 'Copied',
  swipeUpChannels: 'Swipe up for channels',
  quickPickLabel: 'Pick a live channel to start watching',
  hideWatermark: 'Hide AuraDTH watermark',
  showWatermark: 'Show AuraDTH watermark',
};

const OR_DICT: UiDictionary = {
  liveTv: 'ଲାଇଭ୍ ଟିଭି',
  channelGuide: 'ଚ୍ୟାନେଲ୍ ଗାଇଡ୍',
  favorites: 'ପସନ୍ଦ',
  shortcuts: 'ସର୍ଟକଟ୍',
  embed: 'ଏମ୍ବେଡ୍',
  hideGuide: 'ଗାଇଡ୍ ଲୁଚାନ୍ତୁ',
  showGuide: 'ଗାଇଡ୍ ଦେଖାନ୍ତୁ',
  backToTv: 'ଟିଭିକୁ ଫେରନ୍ତୁ',
  fullGuide: 'ସମ୍ପୂର୍ଣ୍ଣ ଗାଇଡ୍',
  guideTitle: 'ଡିଟିଏଚ୍ ଚ୍ୟାନେଲ୍ ଗାଇଡ୍',
  channelsLabel: 'ଚ୍ୟାନେଲ୍',
  available: 'ଉପଲବ୍ଧ',
  unavailable: 'ଅନୁପଲବ୍ଧ',
  all: 'ସବୁ',
  searchPlaceholder: 'ଚ୍ୟାନେଲ୍ ନାମ କିମ୍ବା ନମ୍ବର ଖୋଜନ୍ତୁ',
  allCountries: 'ସବୁ ଦେଶ',
  allLanguages: 'ସବୁ ଭାଷା',
  allCategories: 'ସବୁ ବିଭାଗ',
  loadMore: 'ଆହୁରି ଚ୍ୟାନେଲ୍ ଦେଖନ୍ତୁ',
  loading: 'ଲୋଡ୍ ହେଉଛି...',
  noChannelsTitle: 'କୌଣସି ଚ୍ୟାନେଲ୍ ମିଳିଲା ନାହିଁ',
  noChannelsDesc: 'ସର୍ଚ୍ଚ ଖାଲି କରନ୍ତୁ କିମ୍ବା ସବୁ ଦେଶ ଓ ଭାଷା ବାଛନ୍ତୁ।',
  resetFilters: 'ଫିଲ୍ଟର୍ ରିସେଟ୍ କରନ୍ତୁ',
  streamsCountLabel: (n) => `${toOdiaDigits(n)} ଷ୍ଟ୍ରିମ୍`,
  availableStreamsLabel: (n) => `ଉପଲବ୍ଧ ଷ୍ଟ୍ରିମ୍ (${toOdiaDigits(n)})`,
  streamWord: 'ଷ୍ଟ୍ରିମ୍',
  live: 'ଲାଇଭ୍',
  tuning: 'ଟ୍ୟୁନ୍ ହେଉଛି...',
  offline: 'ଅଫଲାଇନ୍',
  watchingCount: (n) => `${formatViewerCount(n, 'or')} ଜଣ ଦେଖୁଛନ୍ତି`,
  selectChannelTitle: 'ଦେଖିବା ପାଇଁ ଚ୍ୟାନେଲ୍ ବାଛନ୍ତୁ',
  selectChannelDesc: 'ଦେଶ କିମ୍ବା ଓଡ଼ିଆ ଭାଷା ବାଛନ୍ତୁ କିମ୍ବା ପରବର୍ତ୍ତୀ ଚ୍ୟାନେଲ୍ ପାଇଁ ↑ / ↓ ଦବାନ୍ତୁ।',
  unavailableChannelDesc: 'ଏହି ଚ୍ୟାନେଲ୍ ପାଇଁ ବର୍ତ୍ତମାନ କୌଣସି ସକ୍ରିୟ ଷ୍ଟ୍ରିମ୍ ଉପଲବ୍ଧ ନାହିଁ।',
  closedChannelDesc: 'ଏହି ଚ୍ୟାନେଲ୍ ବର୍ତ୍ତମାନ ବନ୍ଦ ଅଛି।',
  nextAvailableBtn: 'ପରବର୍ତ୍ତୀ ଉପଲବ୍ଧ ଚ୍ୟାନେଲ୍ ଚଲାନ୍ତୁ',
  streamErrorTitle: 'ଷ୍ଟ୍ରିମ୍ ଚାଲିପାରିଲା ନାହିଁ',
  streamErrorDesc: 'ଏହି ଷ୍ଟ୍ରିମ୍ ବର୍ତ୍ତମାନ ଉପଲବ୍ଧ ନାହିଁ। ଦୟାକରି ଅନ୍ୟ ଷ୍ଟ୍ରିମ୍ ଚେଷ୍ଟା କରନ୍ତୁ।',
  retryStream: 'ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ',
  tryNextStream: (idx, total) => `ଷ୍ଟ୍ରିମ୍ ${toOdiaDigits(idx)} / ${toOdiaDigits(total)} ଚେଷ୍ଟା କରନ୍ତୁ`,
  testActiveStream: 'ଷ୍ଟ୍ରିମ୍ ଯାଞ୍ଚ କରନ୍ତୁ',
  madeInOdisha: 'ଓଡ଼ିଶାରେ ନିର୍ମିତ',
  disclaimer:
    'ଅଉରାଡିଟିଏଚ୍ ତାଲିକାଭୁକ୍ତ କୌଣସି ଚ୍ୟାନେଲ୍ ହୋଷ୍ଟ କରେ ନାହିଁ। ସମସ୍ତ ଆଇପିଟିଭି ଷ୍ଟ୍ରିମ୍ ଆଇପିଟିଭି-ଓଆରଜିରୁ ନିଆଯାଇଛି ଏବଂ ଇଣ୍ଟରନେଟରେ ସାର୍ବଜନୀନ ଭାବେ ଉପଲବ୍ଧ।',
  embedTitle: 'ଏମ୍ବେଡ୍ ଚ୍ୟାନେଲ୍ ପ୍ଲେୟାର୍',
  embedDesc: 'ଆପଣଙ୍କ ୱେବସାଇଟରେ ଏହି ଲାଇଭ୍ ଚ୍ୟାନେଲ୍ ପ୍ଲେୟାର୍ ଯୋଡ଼ିବା ପାଇଁ କୋଡ୍ କପି କରନ୍ତୁ।',
  copyCode: 'କୋଡ୍ କପି କରନ୍ତୁ',
  copied: 'କପି ହୋଇଗଲା',
  close: 'ବନ୍ଦ କରନ୍ତୁ',
  done: 'ଠିକ୍ ଅଛି',
  channelShort: 'ଚ୍ୟାନେଲ୍',
  languageSwitchLabel: 'EN',
  noStreamBadge: 'ଏମ୍୩ୟୁ୮',
  channelsOnlyTitle: 'ଚ୍ୟାନେଲ୍ ତାଲିକା',
  showChannelsOnlyAria: 'କେବଳ ଚ୍ୟାନେଲ୍ ଦେଖାନ୍ତୁ',
  showFiltersAria: 'ଫିଲ୍ଟର୍ ଦେଖାନ୍ତୁ',
  shareChannel: 'ସେୟାର୍',
  sharedCopied: 'କପି ହୋଇଗଲା',
  swipeUpChannels: 'ଚ୍ୟାନେଲ୍ ବଦଳାଇବାକୁ ଉପରକୁ ସ୍ୱାଇପ୍ କରନ୍ତୁ',
  quickPickLabel: 'ଦେଖିବା ଆରମ୍ଭ କରିବାକୁ ଯେକୌଣସି ଲାଇଭ୍ ଚ୍ୟାନେଲ୍ ବାଛନ୍ତୁ',
  hideWatermark: 'ଅଉରାଡିଟିଏଚ୍ ଲୋଗୋ ଲୁଚାନ୍ତୁ',
  showWatermark: 'ଅଉରାଡିଟିଏଚ୍ ଲୋଗୋ ଦେଖାନ୍ତୁ',
};

export function getUiStrings(lang: UiLang): UiDictionary {
  return lang === 'or' ? OR_DICT : EN_DICT;
}
