import React from 'react';
import {
  Bookmark,
  Languages,
  RotateCcw,
  Search,
  Sliders,
  X,
} from 'lucide-react';
import type {
  AvailabilityFilter,
  CategoryMeta,
  ChannelRecord,
  CountryMeta,
  LanguageMeta,
} from '../types/iptv';
import {
  formatChannelNum,
  formatUiNumber,
  getUiStrings,
  type UiLang,
} from '../i18n/translations';
import { ChannelLogo } from './ChannelLogo';

interface ChannelGuideProps {
  channels: ChannelRecord[];
  totalCount: number;
  availableCount: number;
  unavailableCount: number;
  hasMore: boolean;
  isLoading: boolean;
  selectedChannelId: string | null;
  onSelectChannel: (channel: ChannelRecord) => void;
  onLoadMore: () => void;
  searchQuery: string;
  onChangeSearch: (q: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  selectedCountry: string;
  onChangeCountry: (code: string) => void;
  countries: CountryMeta[];
  selectedLanguage: string;
  onChangeLanguage: (code: string) => void;
  languages: LanguageMeta[];
  selectedCategory: string;
  onChangeCategory: (cat: string) => void;
  categories: CategoryMeta[];
  availability: AvailabilityFilter;
  onChangeAvailability: (a: AvailabilityFilter) => void;
  favoritesOnly: boolean;
  onToggleFavoritesOnly: () => void;
  favoriteIds: Set<string>;
  onToggleFavoriteById: (id: string) => void;
  onResetFilters: () => void;
  layoutMode: 'sidebar' | 'expanded';
  uiLang: UiLang;
  hideFiltersOnMobile?: boolean;
}

export const ChannelGuide: React.FC<ChannelGuideProps> = ({
  channels,
  totalCount,
  availableCount,
  unavailableCount,
  hasMore,
  isLoading,
  selectedChannelId,
  onSelectChannel,
  onLoadMore,
  searchQuery,
  onChangeSearch,
  searchInputRef,
  selectedCountry,
  onChangeCountry,
  countries,
  selectedLanguage,
  onChangeLanguage,
  languages,
  selectedCategory,
  onChangeCategory,
  categories,
  availability,
  onChangeAvailability,
  favoritesOnly,
  onToggleFavoritesOnly,
  favoriteIds,
  onToggleFavoriteById,
  onResetFilters,
  layoutMode,
  uiLang,
  hideFiltersOnMobile = false,
}) => {
  const isExpanded = layoutMode === 'expanded';
  const t = getUiStrings(uiLang);

  return (
    <section
      aria-label={t.channelGuide}
      className="flex flex-col bg-[#131720] border border-slate-800 rounded-xl overflow-hidden h-full"
    >
      {/* Guide Filter Header */}
      <div
        className={`p-3.5 border-b border-slate-800 space-y-3 bg-[#10141D] ${
          hideFiltersOnMobile ? 'hidden md:block' : ''
        }`}
      >
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-slate-100">{t.guideTitle}</h2>
          <p className="text-xs text-slate-400 font-mono-tabular">
            {formatUiNumber(totalCount, uiLang)} {t.channelsLabel} ·{' '}
            <span className="text-emerald-400">
              {formatUiNumber(availableCount, uiLang)} {t.available}
            </span>{' '}
            ·{' '}
            <span className="text-red-400">
              {formatUiNumber(unavailableCount, uiLang)} {t.unavailable}
            </span>
          </p>
        </div>

        {/* Search Input */}
        <div className="relative">
          <label htmlFor="channel-guide-search" className="sr-only">
            {t.searchPlaceholder}
          </label>
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            id="channel-guide-search"
            type="text"
            value={searchQuery}
            onChange={(e) => onChangeSearch(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full pl-9 pr-8 py-2 rounded-lg bg-[#0B0D12] border border-slate-700/80 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onChangeSearch('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Country, Language & Category Selectors */}
        <div
          className={`grid gap-2 ${
            isExpanded ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'
          }`}
        >
          <div>
            <label htmlFor="country-select" className="sr-only">
              Select Country
            </label>
            <select
              id="country-select"
              value={selectedCountry}
              onChange={(e) => onChangeCountry(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#0B0D12] border border-slate-700/80 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
            >
              <option value="ALL">🌐 {t.allCountries}</option>
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.name} ({formatUiNumber(c.availableChannels, uiLang)}/
                  {formatUiNumber(c.totalChannels, uiLang)})
                </option>
              ))}
            </select>
          </div>

          <div className="relative">
            <label htmlFor="language-select" className="sr-only">
              Select Language
            </label>
            <Languages
              className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <select
              id="language-select"
              value={selectedLanguage}
              onChange={(e) => onChangeLanguage(e.target.value)}
              className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#0B0D12] border border-slate-700/80 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
            >
              <option value="ALL">{t.allLanguages}</option>
              {languages.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.name} ({formatUiNumber(lang.availableCount, uiLang)})
                </option>
              ))}
            </select>
          </div>

          <div className={isExpanded ? '' : 'sm:col-span-2'}>
            <label htmlFor="category-select" className="sr-only">
              Select Category
            </label>
            <div className="relative">
              <Sliders
                className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <select
                id="category-select"
                value={selectedCategory}
                onChange={(e) => onChangeCategory(e.target.value)}
                className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#0B0D12] border border-slate-700/80 text-xs text-slate-100 focus:outline-none focus:border-sky-400"
              >
                <option value="ALL">{t.allCategories}</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name} ({formatUiNumber(cat.channelCount, uiLang)})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Availability Segmented Tabs + Favorites Toggle */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div
            className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0D12] border border-slate-800"
            role="group"
            aria-label="Filter by availability"
          >
            {(
              [
                { key: 'all', label: t.all },
                { key: 'available', label: t.available },
                { key: 'unavailable', label: t.unavailable },
              ] as const
            ).map((tab) => {
              const active = availability === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => onChangeAvailability(tab.key)}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? tab.key === 'available'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : tab.key === 'unavailable'
                          ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                          : 'bg-sky-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleFavoritesOnly}
            aria-pressed={favoritesOnly}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              favoritesOnly
                ? 'bg-amber-400/15 border-amber-400/40 text-amber-300'
                : 'bg-[#0B0D12] border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            <Bookmark className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-amber-400' : ''}`} />
            <span>
              {t.favorites} ({formatUiNumber(favoriteIds.size, uiLang)})
            </span>
          </button>
        </div>
      </div>

      {/* Channel List Body */}
      <div
        className={`flex-1 overflow-y-auto ${
          isExpanded
            ? 'p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 content-start'
            : 'divide-y divide-slate-800/70'
        }`}
        data-testid="channel-list"
      >
        {isLoading && channels.length === 0 ? (
          <div className="p-4 space-y-2.5 col-span-full">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="h-14 rounded-lg bg-slate-800/40 animate-pulse border border-slate-800/60"
              />
            ))}
          </div>
        ) : channels.length === 0 ? (
          <div className="p-8 text-center col-span-full flex flex-col items-center justify-center">
            <p className="text-sm font-medium text-slate-200">{t.noChannelsTitle}</p>
            <p className="text-xs text-slate-400 mt-1">{t.noChannelsDesc}</p>
            <button
              type="button"
              onClick={onResetFilters}
              className="mt-4 flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t.resetFilters}
            </button>
          </div>
        ) : (
          channels.map((ch) => {
            const isSelected = ch.id === selectedChannelId;
            const isFav = favoriteIds.has(ch.id);
            const streamCount = ch.streams.length;

            return (
              <div
                key={ch.id}
                className={`flex items-center gap-2 transition-colors ${
                  isExpanded
                    ? `rounded-xl border px-3 py-2.5 ${
                        isSelected
                          ? 'bg-sky-500/15 border-sky-500/60'
                          : ch.isAvailable
                            ? 'bg-[#0F131B] border-slate-800 hover:border-slate-700'
                            : 'bg-[#0B0D12]/60 border-slate-800/60 opacity-55'
                      }`
                    : `px-3 py-2.5 ${
                        isSelected
                          ? 'bg-sky-500/15'
                          : ch.isAvailable
                            ? 'hover:bg-slate-800/50'
                            : 'bg-slate-950/30 opacity-55 hover:opacity-75'
                      }`
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectChannel(ch)}
                  className="flex items-center gap-3 flex-1 min-w-0 text-left focus-visible:outline-2 focus-visible:outline-sky-400 rounded-md"
                >
                  <span className="font-mono-tabular text-xs font-semibold text-slate-400 w-9 shrink-0">
                    {formatChannelNum(ch.channelNumber, uiLang)}
                  </span>

                  <ChannelLogo
                    src={ch.logo}
                    name={ch.name}
                    available={ch.isAvailable}
                    size="sm"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1.5 truncate">
                      <span
                        className={`text-sm font-medium truncate ${
                          ch.isAvailable ? 'text-slate-100' : 'text-slate-400'
                        }`}
                      >
                        {ch.name}
                      </span>
                      {ch.nativeName && (
                        <span className="text-xs text-sky-300/85 truncate shrink-0 max-w-[45%]">
                          {ch.nativeName}
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-400 truncate mt-0.5">
                      <span>{ch.countryFlag} {ch.country}</span>
                      {ch.languageNames.length > 0 && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="text-slate-300">
                            {ch.languageNames.slice(0, 2).join(', ')}
                          </span>
                        </>
                      )}
                      {ch.categories.length > 0 && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="capitalize">{ch.categories[0]}</span>
                        </>
                      )}
                      {streamCount > 1 && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono-tabular text-sky-400">
                            {t.streamsCountLabel(streamCount)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Green Available / Red Unavailable Indicator */}
                  <div className="flex items-center gap-1.5 shrink-0 text-[11px] font-medium">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        ch.isAvailable ? 'bg-emerald-400' : 'bg-red-500'
                      }`}
                      aria-hidden="true"
                    />
                    <span className={ch.isAvailable ? 'text-emerald-400' : 'text-red-400'}>
                      {ch.isAvailable ? t.available : t.unavailable}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleFavoriteById(ch.id)}
                  aria-label={
                    isFav ? `Remove ${ch.name} from favorites` : `Add ${ch.name} to favorites`
                  }
                  className={`p-1.5 rounded-md shrink-0 transition-colors ${
                    isFav ? 'text-amber-400' : 'text-slate-600 hover:text-slate-300'
                  }`}
                >
                  <Bookmark className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400' : ''}`} />
                </button>
              </div>
            );
          })
        )}

        {hasMore && (
          <div className="p-3 text-center col-span-full">
            <button
              type="button"
              onClick={onLoadMore}
              disabled={isLoading}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors disabled:opacity-50"
            >
              {isLoading ? t.loading : t.loadMore}
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
