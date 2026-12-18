export interface RawChannel {
  id: string;
  name: string;
  alt_names?: string[];
  network?: string | null;
  owners?: string[];
  country: string;
  categories?: string[];
  is_nsfw?: boolean;
  launched?: string | null;
  closed?: string | null;
  replaced_by?: string | null;
  website?: string | null;
}

export interface RawStream {
  channel: string | null;
  feed: string | null;
  title: string;
  url: string;
  quality?: string | null;
  labels?: string[];
  user_agent?: string | null;
  referrer?: string | null;
}

export interface RawFeed {
  channel: string;
  id: string;
  name: string;
  alt_names?: string[];
  is_main?: boolean;
  broadcast_area?: string[];
  timezones?: string[];
  languages?: string[];
  format?: string | null;
}

export interface RawLogo {
  channel: string;
  feed?: string | null;
  in_use?: boolean;
  width?: number;
  height?: number;
  format?: string | null;
  url: string;
}

export interface RawCountry {
  name: string;
  code: string;
  languages: string[];
  flag: string;
}

export interface RawLanguage {
  code: string;
  name: string;
}

export interface RawCategory {
  id: string;
  name: string;
  description?: string;
}

export interface StreamEntry {
  id: string;
  title: string;
  url: string;
  feed: string | null;
  quality: string | null;
  labels: string[];
  userAgent: string | null;
  referrer: string | null;
}

export interface ChannelRecord {
  id: string;
  channelNumber: number;
  name: string;
  nativeName: string | null;
  altNames: string[];
  country: string;
  countryName: string;
  countryFlag: string;
  categories: string[];
  languages: string[];
  languageNames: string[];
  network: string | null;
  website: string | null;
  logo: string | null;
  isClosed: boolean;
  isAvailable: boolean;
  streams: StreamEntry[];
}

export interface CountryMeta {
  code: string;
  name: string;
  flag: string;
  languages: string[];
  totalChannels: number;
  availableChannels: number;
}

export interface LanguageMeta {
  code: string;
  name: string;
  channelCount: number;
  availableCount: number;
}

export interface CategoryMeta {
  id: string;
  name: string;
  channelCount: number;
}

export type AvailabilityFilter = 'all' | 'available' | 'unavailable';
export type StreamHealth = 'unknown' | 'checking' | 'live' | 'offline';
export type AspectRatioMode = 'contain' | 'cover' | 'fill';

export interface ChannelsResponse {
  channels: ChannelRecord[];
  total: number;
  availableCount: number;
  unavailableCount: number;
  hasMore: boolean;
  source: 'iptv-org' | 'fallback';
}

export interface MetaResponse {
  countries: CountryMeta[];
  languages: LanguageMeta[];
  categories: CategoryMeta[];
  totalChannels: number;
  totalAvailable: number;
  totalStreams: number;
  updatedAt: string;
}
