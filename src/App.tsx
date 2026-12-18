import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { ChannelGuide } from './components/ChannelGuide';
import { ChannelLogo } from './components/ChannelLogo';
import { EmbedModal } from './components/EmbedModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { VideoPlayer } from './components/VideoPlayer';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useWebRtcViewers } from './hooks/useWebRtcViewers';
import { formatChannelNum, formatUiNumber, getUiStrings, type UiLang } from './i18n/translations';
import type {
  AspectRatioMode,
  AvailabilityFilter,
  CategoryMeta,
  ChannelRecord,
  ChannelsResponse,
  CountryMeta,
  LanguageMeta,
  MetaResponse,
  StreamHealth,
} from './types/iptv';
import {
  buildChannelRoutePath,
  parseChannelRoutePath,
  stepChannelIndex,
} from './utils/iptvData';
import {
  fetchApiJsonOrFallback,
  getClientChannelsFallback,
  getClientMetaFallback,
  resolveChannelClientFallback,
} from './utils/clientIptvFallback';

const PAGE_SIZE = 300;
const CANONICAL_ORIGIN = 'https://auradth.cv';

export default function App() {
  // Detect initial route (/india/odia/kalinga-tv or /embed/india/odia/kalinga-tv)
  const initialRoute = useMemo(() => parseChannelRoutePath(window.location.pathname), []);
  const isEmbedMode = initialRoute.isEmbed;

  // Persisted user preferences (defaults: India all channels, unmuted, English UI)
  const [selectedCountry, setSelectedCountry] = useLocalStorage<string>('auradth_country', 'IN');
  const [selectedLanguage, setSelectedLanguage] = useLocalStorage<string>('auradth_language', 'ALL');
  const [selectedCategory, setSelectedCategory] = useLocalStorage<string>('auradth_category', 'ALL');
  const [availability, setAvailability] = useLocalStorage<AvailabilityFilter>('auradth_availability', 'all');
  const [favoriteIdsList, setFavoriteIdsList] = useLocalStorage<string[]>('auradth_favorites', []);
  const [aspectRatio, setAspectRatio] = useLocalStorage<AspectRatioMode>('auradth_aspect', 'contain');
  const [volume, setVolume] = useLocalStorage<number>('auradth_volume', 0.85);
  const [isMuted, setIsMuted] = useLocalStorage<boolean>('auradth_muted_v2', false);
  const [uiLang, setUiLang] = useLocalStorage<UiLang>('auradth_ui_lang', 'en');

  // Directory & Metadata state
  const [countries, setCountries] = useState<CountryMeta[]>([]);
  const [languages, setLanguages] = useState<LanguageMeta[]>([]);
  const [categories, setCategories] = useState<CategoryMeta[]>([]);
  const [channels, setChannels] = useState<ChannelRecord[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [availableCount, setAvailableCount] = useState(0);
  const [unavailableCount, setUnavailableCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // UI & Player State
  const [viewMode, setViewMode] = useState<'tv' | 'guide'>('tv');
  const [showGuide, setShowGuide] = useState(true);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [offset, setOffset] = useState(0);

  const [currentChannel, setCurrentChannel] = useState<ChannelRecord | null>(null);
  const [routeResolved, setRouteResolved] = useState(!initialRoute.channelSlug);
  const [previousChannelId, setPreviousChannelId] = useState<string | null>(null);
  const [activeStreamIndex, setActiveStreamIndex] = useState(0);
  const [showOsd, setShowOsd] = useState(true);
  const [numericBuffer, setNumericBuffer] = useState('');
  const [streamHealthMap, setStreamHealthMap] = useState<Record<string, StreamHealth>>({});

  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showEmbedModal, setShowEmbedModal] = useState(false);
  const [mobileChannelsOnly, setMobileChannelsOnly] = useState(false);
  const [indiaOdiaSpotlight, setIndiaOdiaSpotlight] = useState<ChannelRecord[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const osdTimerRef = useRef<number | null>(null);
  const numericTimerRef = useRef<number | null>(null);

  const t = getUiStrings(uiLang);
  const favoriteIds = useMemo(() => new Set(favoriteIdsList), [favoriteIdsList]);

  // WebRTC room presence keyed by canonical channel URL (/india/odia/kalinga-tv)
  const channelRoomPath = useMemo(
    () => (currentChannel ? buildChannelRoutePath(currentChannel, false) : null),
    [currentChannel]
  );
  const { viewerCount } = useWebRtcViewers(channelRoomPath);

  // Normalize legacy multi-country localStorage values back to India
  useEffect(() => {
    if (selectedCountry.includes(',')) {
      setSelectedCountry('IN');
    }
  }, [selectedCountry, setSelectedCountry]);

  // Apply optional bouquet/language query params when navigated from GitHub Pages portal
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    const qCountry = qs.get('country');
    const qLanguage = qs.get('language');
    const qCategory = qs.get('category');
    if (qCountry) setSelectedCountry(qCountry);
    if (qLanguage) setSelectedLanguage(qLanguage);
    if (qCategory) setSelectedCategory(qCategory);
  }, [setSelectedCategory, setSelectedCountry, setSelectedLanguage]);

  // Resolve deep-linked channel URL on initial load
  useEffect(() => {
    if (!initialRoute.channelSlug) return;
    let active = true;
    const params = new URLSearchParams({
      channelSlug: initialRoute.channelSlug,
    });
    if (initialRoute.countrySlug) params.set('countrySlug', initialRoute.countrySlug);
    if (initialRoute.languageSlug) params.set('languageSlug', initialRoute.languageSlug);

    fetchApiJsonOrFallback<{ channel: ChannelRecord } | null>(
      `/api/iptv/resolve?${params.toString()}`,
      () =>
        resolveChannelClientFallback(
          initialRoute.countrySlug || '',
          initialRoute.languageSlug || '',
          initialRoute.channelSlug || ''
        )
    )
      .then((data) => {
        if (!active) return;
        if (data?.channel) {
          setCurrentChannel(data.channel);
          setSelectedCountry(data.channel.country || 'IN');
        }
        setRouteResolved(true);
      })
      .catch(() => {
        if (active) setRouteResolved(true);
      });

    return () => {
      active = false;
    };
  }, [initialRoute, setSelectedCountry]);

  // Update browser URL + dynamic SEO tags (no schema data) whenever tuned channel changes
  useEffect(() => {
    if (!currentChannel || isEmbedMode) return;
    const nextPath = buildChannelRoutePath(currentChannel, false);
    if (window.location.pathname !== nextPath) {
      window.history.replaceState(null, '', nextPath);
    }

    const langLabel = currentChannel.languageNames.join(', ') || 'Live';
    const title = `${currentChannel.name} Live (${langLabel}) | AuraDTH - Free Live Tv Channels`;
    const desc = `Watch ${currentChannel.name}${currentChannel.nativeName ? ` (${currentChannel.nativeName})` : ''} live online free in ${langLabel} from ${currentChannel.countryName} on AuraDTH. Stream Indian languages including Odia, Gujarati, Hindi, Marathi, Bengali, Tamil, Telugu, Malayalam, and Kannada.`;

    document.title = title;
    const setMeta = (selector: string, val: string) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute(el.tagName === 'LINK' ? 'href' : 'content', val);
    };
    setMeta('meta[name="description"]', desc);
    setMeta('meta[property="og:title"]', title);
    setMeta('meta[property="og:description"]', desc);
    setMeta('meta[property="og:url"]', `${CANONICAL_ORIGIN}${nextPath}`);
    setMeta('meta[name="twitter:title"]', title);
    setMeta('meta[name="twitter:description"]', desc);
    setMeta('link[rel="canonical"]', `${CANONICAL_ORIGIN}${nextPath}`);
  }, [currentChannel, isEmbedMode]);

  // Debounce search query
  useEffect(() => {
    const id = window.setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 180);
    return () => window.clearTimeout(id);
  }, [searchQuery]);

  const selectedLanguageRef = useRef(selectedLanguage);
  selectedLanguageRef.current = selectedLanguage;
  const selectedCategoryRef = useRef(selectedCategory);
  selectedCategoryRef.current = selectedCategory;

  // Load IPTV-org metadata scoped to selectedCountry & selectedLanguage (only available languages/categories)
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({
      country: selectedCountry,
      language: selectedLanguage,
    });
    fetchApiJsonOrFallback<MetaResponse>(`/api/iptv/meta?${params.toString()}`, () =>
      getClientMetaFallback(selectedCountry, selectedLanguage)
    )
      .then((meta) => {
        if (!active) return;
        setCountries(meta.countries);
        setLanguages(meta.languages);
        setCategories(meta.categories);

        // Reset language filter if selected language isn't available in the newly chosen country
        if (
          selectedLanguageRef.current !== 'ALL' &&
          !meta.languages.some((l) => l.code === selectedLanguageRef.current)
        ) {
          setSelectedLanguage('ALL');
        }
        // Reset category filter if selected category has no available channels in selected language
        if (
          selectedCategoryRef.current !== 'ALL' &&
          !meta.categories.some((c) => c.id === selectedCategoryRef.current)
        ) {
          setSelectedCategory('ALL');
        }
      })
      .catch((err) => {
        if (active) setFetchError(err instanceof Error ? err.message : 'Network error');
      });
    return () => {
      active = false;
    };
  }, [selectedCountry, selectedLanguage, setSelectedCategory, setSelectedLanguage]);

  // Fetch filtered channels whenever filter state changes
  useEffect(() => {
    if (!routeResolved || isEmbedMode) return;
    let active = true;
    setIsLoading(true);
    setFetchError(null);
    setOffset(0);

    const params = new URLSearchParams({
      country: selectedCountry,
      language: selectedLanguage,
      category: selectedCategory,
      availability,
      limit: String(PAGE_SIZE),
      offset: '0',
    });
    if (debouncedSearch.trim()) params.set('q', debouncedSearch.trim());
    if (favoritesOnly) {
      params.set('favoritesOnly', '1');
      params.set('favorites', favoriteIdsList.join(','));
    }

    fetchApiJsonOrFallback<ChannelsResponse>(`/api/iptv/channels?${params.toString()}`, () =>
      getClientChannelsFallback({
        country: selectedCountry,
        language: selectedLanguage,
        category: selectedCategory,
        availability,
        favoritesOnly,
        favoriteIds: favoritesOnly ? favoriteIds : undefined,
        searchQuery: debouncedSearch.trim(),
        offset: 0,
        limit: PAGE_SIZE,
      })
    )
      .then((data) => {
        if (!active) return;
        setChannels(data.channels);
        setTotalCount(data.total);
        setAvailableCount(data.availableCount);
        setUnavailableCount(data.unavailableCount);
        setHasMore(data.hasMore);
        setIsLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setIsLoading(false);
        setFetchError(err instanceof Error ? err.message : 'Failed to load channel list');
      });

    return () => {
      active = false;
    };
  }, [
    routeResolved,
    isEmbedMode,
    selectedCountry,
    selectedLanguage,
    selectedCategory,
    availability,
    debouncedSearch,
    favoritesOnly,
    favoriteIdsList,
  ]);

  // Fetch India Odia channels (including Tarang TV 9675) when India is selected so Odia picks show in player
  useEffect(() => {
    if (isEmbedMode || selectedCountry !== 'IN') {
      setIndiaOdiaSpotlight([]);
      return;
    }
    let active = true;
    fetchApiJsonOrFallback<ChannelsResponse | null>(
      '/api/iptv/channels?country=IN&language=ori&availability=available&limit=50',
      () =>
        getClientChannelsFallback({
          country: 'IN',
          language: 'ori',
          category: 'ALL',
          availability: 'available',
          favoritesOnly: false,
          searchQuery: '',
          offset: 0,
          limit: 50,
        })
    )
      .then((data) => {
        if (!active || !data?.channels) return;
        const sorted = [...data.channels].sort((a, b) => {
          const aTarang = a.channelNumber === 9675 || a.id === 'TarangTV.in' ? 0 : /tarang/i.test(a.name) ? 1 : 2;
          const bTarang = b.channelNumber === 9675 || b.id === 'TarangTV.in' ? 0 : /tarang/i.test(b.name) ? 1 : 2;
          if (aTarang !== bTarang) return aTarang - bTarang;
          return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
        });
        setIndiaOdiaSpotlight(sorted);
      })
      .catch(() => {
        if (active) setIndiaOdiaSpotlight([]);
      });
    return () => {
      active = false;
    };
  }, [isEmbedMode, selectedCountry]);

  const playerQuickChannels = useMemo(() => {
    const showIndiaOdia =
      selectedCountry === 'IN' &&
      (selectedLanguage === 'ALL' || selectedLanguage === 'ori') &&
      selectedCategory === 'ALL' &&
      !debouncedSearch.trim() &&
      !favoritesOnly &&
      availability !== 'unavailable' &&
      indiaOdiaSpotlight.length > 0;

    if (!showIndiaOdia) return channels;
    const seen = new Set<string>();
    const merged: ChannelRecord[] = [];
    for (const ch of indiaOdiaSpotlight) {
      if (!seen.has(ch.id)) {
        seen.add(ch.id);
        merged.push(ch);
      }
    }
    for (const ch of channels) {
      if (!seen.has(ch.id)) {
        seen.add(ch.id);
        merged.push(ch);
      }
    }
    return merged;
  }, [
    availability,
    channels,
    debouncedSearch,
    favoritesOnly,
    indiaOdiaSpotlight,
    selectedCategory,
    selectedCountry,
    selectedLanguage,
  ]);

  const handleLoadMore = useCallback(() => {
    const nextOffset = offset + PAGE_SIZE;
    setIsLoading(true);

    const params = new URLSearchParams({
      country: selectedCountry,
      language: selectedLanguage,
      category: selectedCategory,
      availability,
      limit: String(PAGE_SIZE),
      offset: String(nextOffset),
    });
    if (debouncedSearch.trim()) params.set('q', debouncedSearch.trim());
    if (favoritesOnly) {
      params.set('favoritesOnly', '1');
      params.set('favorites', favoriteIdsList.join(','));
    }

    fetchApiJsonOrFallback<ChannelsResponse>(`/api/iptv/channels?${params.toString()}`, () =>
      getClientChannelsFallback({
        country: selectedCountry,
        language: selectedLanguage,
        category: selectedCategory,
        availability,
        favoritesOnly,
        favoriteIds: favoritesOnly ? favoriteIds : undefined,
        searchQuery: debouncedSearch.trim(),
        offset: nextOffset,
        limit: PAGE_SIZE,
      })
    )
      .then((data) => {
        setChannels((prev) => [...prev, ...data.channels]);
        setOffset(nextOffset);
        setHasMore(data.hasMore);
        setIsLoading(false);
      })
      .catch(() => {
        setIsLoading(false);
      });
  }, [
    offset,
    selectedCountry,
    selectedLanguage,
    selectedCategory,
    availability,
    debouncedSearch,
    favoritesOnly,
    favoriteIdsList,
  ]);

  const flashOsd = useCallback(() => {
    setShowOsd(true);
    if (osdTimerRef.current) window.clearTimeout(osdTimerRef.current);
    osdTimerRef.current = window.setTimeout(() => {
      setShowOsd(false);
    }, 5500);
  }, []);

  const tuneChannel = useCallback(
    (ch: ChannelRecord, switchToTv = false) => {
      setCurrentChannel((prev) => {
        if (prev && prev.id !== ch.id) {
          setPreviousChannelId(prev.id);
        }
        return ch;
      });
      setActiveStreamIndex(0);
      flashOsd();
      if (switchToTv) {
        setViewMode('tv');
      }
    },
    [flashOsd]
  );

  const handleChannelStep = useCallback(
    (dir: 1 | -1) => {
      const next = stepChannelIndex(channels, currentChannel?.id ?? null, dir, true);
      if (next) {
        tuneChannel(next);
      }
    },
    [channels, currentChannel?.id, tuneChannel]
  );

  const handleToggleFavoriteById = useCallback(
    (id: string) => {
      setFavoriteIdsList((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
      );
    },
    [setFavoriteIdsList]
  );

  const handleToggleCurrentFavorite = useCallback(() => {
    if (!currentChannel) return;
    handleToggleFavoriteById(currentChannel.id);
  }, [currentChannel, handleToggleFavoriteById]);

  const handleCycleAspectRatio = useCallback(() => {
    setAspectRatio((prev) =>
      prev === 'contain' ? 'cover' : prev === 'cover' ? 'fill' : 'contain'
    );
  }, [setAspectRatio]);

  const handleUpdateStreamHealth = useCallback((url: string, health: StreamHealth) => {
    setStreamHealthMap((prev) => (prev[url] === health ? prev : { ...prev, [url]: health }));
  }, []);

  const handleResetFilters = useCallback(() => {
    setSelectedCountry('IN');
    setSelectedLanguage('ALL');
    setSelectedCategory('ALL');
    setAvailability('all');
    setFavoritesOnly(false);
    setSearchQuery('');
  }, [setAvailability, setSelectedCategory, setSelectedCountry, setSelectedLanguage]);

  const commitNumericEntry = useCallback(
    (digits: string) => {
      const targetNum = Number(digits);
      if (!Number.isFinite(targetNum) || targetNum <= 0) return;
      const exact = channels.find((c) => c.channelNumber === targetNum);
      if (exact) {
        tuneChannel(exact);
      } else if (channels[targetNum - 1]) {
        tuneChannel(channels[targetNum - 1]);
      }
    },
    [channels, tuneChannel]
  );

  // Global DTH Keyboard Shortcuts
  useEffect(() => {
    if (isEmbedMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (showShortcutsModal) {
          setShowShortcutsModal(false);
          return;
        }
        if (showEmbedModal) {
          setShowEmbedModal(false);
          return;
        }
        if (numericBuffer) {
          setNumericBuffer('');
          return;
        }
        if (isTyping && target) {
          target.blur();
        }
        return;
      }

      if (isTyping || showShortcutsModal || showEmbedModal) {
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        setNumericBuffer((prev) => {
          const next = (prev + e.key).slice(0, 4);
          if (numericTimerRef.current) window.clearTimeout(numericTimerRef.current);
          numericTimerRef.current = window.setTimeout(() => {
            commitNumericEntry(next);
            setNumericBuffer('');
          }, 1100);
          return next;
        });
        return;
      }

      if (e.key === 'Enter' && numericBuffer) {
        e.preventDefault();
        if (numericTimerRef.current) window.clearTimeout(numericTimerRef.current);
        commitNumericEntry(numericBuffer);
        setNumericBuffer('');
        return;
      }

      switch (e.key) {
        case 'ArrowUp':
        case 'PageUp':
          e.preventDefault();
          handleChannelStep(-1);
          break;
        case 'ArrowDown':
        case 'PageDown':
          e.preventDefault();
          handleChannelStep(1);
          break;
        case ' ':
        case 'k':
        case 'K': {
          e.preventDefault();
          const video = videoRef.current;
          if (video) {
            if (video.paused) video.play().catch(() => {});
            else video.pause();
          }
          break;
        }
        case 'm':
        case 'M':
          e.preventDefault();
          setIsMuted((m) => !m);
          break;
        case '+':
        case '=':
          e.preventDefault();
          setIsMuted(false);
          setVolume((v) => Math.min(1, Number((v + 0.1).toFixed(2))));
          break;
        case '-':
        case '_':
          e.preventDefault();
          setVolume((v) => Math.max(0, Number((v - 0.1).toFixed(2))));
          break;
        case 's':
        case 'S':
          e.preventDefault();
          if (currentChannel && currentChannel.streams.length > 1) {
            setActiveStreamIndex((idx) => (idx + 1) % currentChannel.streams.length);
            flashOsd();
          }
          break;
        case 'a':
        case 'A':
          e.preventDefault();
          handleCycleAspectRatio();
          break;
        case 'f':
        case 'F': {
          e.preventDefault();
          const stage =
            videoRef.current?.closest('.auradth-player-stage') || videoRef.current?.parentElement;
          if (stage) {
            if (!document.fullscreenElement) stage.requestFullscreen().catch(() => {});
            else document.exitFullscreen().catch(() => {});
          }
          break;
        }
        case 'v':
        case 'V': {
          e.preventDefault();
          const video = videoRef.current;
          if (video && document.pictureInPictureEnabled) {
            if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
            else video.requestPictureInPicture().catch(() => {});
          }
          break;
        }
        case 'b':
        case 'B':
          e.preventDefault();
          handleToggleCurrentFavorite();
          break;
        case 'l':
        case 'L':
          if (previousChannelId) {
            e.preventDefault();
            const prev = channels.find((c) => c.id === previousChannelId);
            if (prev) tuneChannel(prev);
          }
          break;
        case 'g':
        case 'G':
          e.preventDefault();
          if (viewMode === 'guide') {
            setViewMode('tv');
            setShowGuide(true);
          } else {
            setShowGuide((g) => !g);
          }
          break;
        case 'i':
        case 'I':
          e.preventDefault();
          setShowOsd((v) => !v);
          break;
        case '/':
          e.preventDefault();
          if (viewMode === 'tv' && !showGuide) setShowGuide(true);
          window.setTimeout(() => searchInputRef.current?.focus(), 40);
          break;
        case '?':
          e.preventDefault();
          setShowShortcutsModal((s) => !s);
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isEmbedMode,
    channels,
    commitNumericEntry,
    currentChannel,
    flashOsd,
    handleChannelStep,
    handleCycleAspectRatio,
    handleToggleCurrentFavorite,
    numericBuffer,
    previousChannelId,
    setIsMuted,
    setVolume,
    showEmbedModal,
    showGuide,
    showShortcutsModal,
    tuneChannel,
    viewMode,
  ]);

  // Clean standalone Embed Player view (/embed/country/language/channel)
  if (isEmbedMode) {
    return (
      <div className="min-h-screen w-full bg-black flex items-center justify-center p-2 sm:p-4">
        <div className="w-full max-w-5xl">
          <VideoPlayer
            channel={currentChannel}
            activeStreamIndex={activeStreamIndex}
            onSelectStreamIndex={setActiveStreamIndex}
            onChannelStep={handleChannelStep}
            isFavorite={false}
            onToggleFavorite={() => {}}
            showGuide={false}
            onToggleGuide={() => {}}
            showOsd={false}
            onToggleOsd={() => {}}
            numericBuffer=""
            aspectRatio={aspectRatio}
            onCycleAspectRatio={handleCycleAspectRatio}
            streamHealthMap={streamHealthMap}
            onUpdateStreamHealth={handleUpdateStreamHealth}
            videoRef={videoRef}
            isMuted={isMuted}
            onToggleMute={() => setIsMuted((m) => !m)}
            volume={volume}
            onChangeVolume={(val) => {
              setVolume(val);
              if (val > 0 && isMuted) setIsMuted(false);
            }}
            viewerCount={viewerCount}
            uiLang={uiLang}
            isEmbed
          />
        </div>
      </div>
    );
  }

  const currentYear = formatUiNumber(new Date().getFullYear(), uiLang).replace(/,/g, '');

  return (
    <div className="min-h-screen bg-[#0B0D12] text-[#F1F5F9] flex flex-col">
      {/* Three-Zone Top Bar */}
      <header className="h-14 border-b border-slate-800/90 bg-[#0E1118] px-4 sm:px-6 flex items-center justify-between gap-6 shrink-0">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            setViewMode('tv');
          }}
          className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          <img src="/favicon.svg" alt="AuraDTH" className="w-7 h-7 rounded-md shrink-0" />
          <span>{uiLang === 'or' ? 'ଅଉରାଡିଟିଏଚ୍' : 'AuraDTH'}</span>
        </a>

        <nav className="hidden md:flex items-center gap-5 text-sm font-medium" aria-label="Primary">
          <button
            type="button"
            onClick={() => setViewMode('tv')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              viewMode === 'tv' && !favoritesOnly
                ? 'border-sky-400 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-100'
            }`}
          >
            {t.liveTv}
          </button>
          <button
            type="button"
            onClick={() => {
              setFavoritesOnly(false);
              setViewMode('guide');
            }}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              viewMode === 'guide' && !favoritesOnly
                ? 'border-sky-400 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-100'
            }`}
          >
            {t.channelGuide}
          </button>
          <button
            type="button"
            onClick={() => {
              setFavoritesOnly((f) => !f);
              setViewMode('guide');
            }}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              favoritesOnly
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-slate-400 hover:text-slate-100'
            }`}
          >
            {t.favorites}
          </button>
          <button
            type="button"
            onClick={() => setShowEmbedModal(true)}
            disabled={!currentChannel}
            className="hidden md:inline-flex whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent text-slate-400 hover:text-slate-100 disabled:opacity-40 transition-colors"
          >
            {t.embed}
          </button>
          <button
            type="button"
            onClick={() => setShowShortcutsModal(true)}
            className="hidden md:inline-flex whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent text-slate-400 hover:text-slate-100 transition-colors"
          >
            {t.shortcuts}
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          {/* UI Language Switcher (English / Odia) */}
          <button
            type="button"
            onClick={() => setUiLang((l) => (l === 'en' ? 'or' : 'en'))}
            aria-label="Switch interface language"
            className="px-3 py-1.5 rounded-lg bg-[#161B26] hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-sky-300 transition-colors whitespace-nowrap shrink-0"
          >
            {t.languageSwitchLabel}
          </button>

          <button
            type="button"
            onClick={() => {
              if (viewMode === 'guide') {
                setViewMode('tv');
              } else {
                setShowGuide((g) => !g);
              }
            }}
            className="hidden lg:inline-flex px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            {viewMode === 'guide' ? t.backToTv : showGuide ? t.hideGuide : t.showGuide}
          </button>
          <button
            type="button"
            onClick={() => setViewMode((m) => (m === 'guide' ? 'tv' : 'guide'))}
            className="lg:hidden px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            {viewMode === 'guide' ? t.liveTv : t.fullGuide}
          </button>
        </div>
      </header>

      {/* Simplified Mobile Navigation Strip (No Shortcuts, No Embed on mobile) */}
      <nav
        className="flex md:hidden items-center gap-4 px-4 py-2 border-b border-slate-800/80 bg-[#0E1118] text-xs font-medium overflow-x-auto"
        aria-label="Mobile navigation"
      >
        <button
          type="button"
          onClick={() => {
            setFavoritesOnly(false);
            setViewMode('tv');
          }}
          className={`whitespace-nowrap shrink-0 ${
            viewMode === 'tv' && !favoritesOnly ? 'text-sky-400' : 'text-slate-400'
          }`}
        >
          {t.liveTv}
        </button>
        <button
          type="button"
          onClick={() => {
            setFavoritesOnly(false);
            setViewMode('guide');
          }}
          className={`whitespace-nowrap shrink-0 ${
            viewMode === 'guide' && !favoritesOnly ? 'text-sky-400' : 'text-slate-400'
          }`}
        >
          {t.channelGuide}
        </button>
        <button
          type="button"
          onClick={() => {
            setFavoritesOnly((f) => !f);
            setViewMode('guide');
          }}
          className={`whitespace-nowrap shrink-0 ${
            favoritesOnly ? 'text-amber-300' : 'text-slate-300'
          }`}
        >
          {t.favorites}
        </button>
      </nav>

      {fetchError && (
        <div
          role="alert"
          className="mx-4 sm:mx-6 mt-3 px-4 py-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300"
        >
          {fetchError}
        </div>
      )}

      {/* Main DTH Stage */}
      <main className="flex-1 p-4 sm:p-6 max-w-[1680px] w-full mx-auto">
        {viewMode === 'guide' ? (
          <div className="h-[calc(100vh-7.5rem)] min-h-[540px]">
            <ChannelGuide
              channels={channels}
              totalCount={totalCount}
              availableCount={availableCount}
              unavailableCount={unavailableCount}
              hasMore={hasMore}
              isLoading={isLoading}
              selectedChannelId={currentChannel?.id ?? null}
              onSelectChannel={(ch) => tuneChannel(ch, true)}
              onLoadMore={handleLoadMore}
              searchQuery={searchQuery}
              onChangeSearch={setSearchQuery}
              searchInputRef={searchInputRef}
              selectedCountry={selectedCountry}
              onChangeCountry={setSelectedCountry}
              countries={countries}
              selectedLanguage={selectedLanguage}
              onChangeLanguage={setSelectedLanguage}
              languages={languages}
              selectedCategory={selectedCategory}
              onChangeCategory={setSelectedCategory}
              categories={categories}
              availability={availability}
              onChangeAvailability={setAvailability}
              favoritesOnly={favoritesOnly}
              onToggleFavoritesOnly={() => setFavoritesOnly((f) => !f)}
              favoriteIds={favoriteIds}
              onToggleFavoriteById={handleToggleFavoriteById}
              onResetFilters={handleResetFilters}
              layoutMode="expanded"
              uiLang={uiLang}
              hideFiltersOnMobile={mobileChannelsOnly}
            />
          </div>
        ) : (
          <div className="flex flex-col lg:flex-row gap-5 items-stretch">
            <div className="flex-1 min-w-0">
              <VideoPlayer
                channel={currentChannel}
                activeStreamIndex={activeStreamIndex}
                onSelectStreamIndex={(idx) => {
                  setActiveStreamIndex(idx);
                  flashOsd();
                }}
                onChannelStep={handleChannelStep}
                isFavorite={currentChannel ? favoriteIds.has(currentChannel.id) : false}
                onToggleFavorite={handleToggleCurrentFavorite}
                showGuide={showGuide}
                onToggleGuide={() => setShowGuide((g) => !g)}
                showOsd={showOsd}
                onToggleOsd={() => setShowOsd((v) => !v)}
                numericBuffer={numericBuffer}
                aspectRatio={aspectRatio}
                onCycleAspectRatio={handleCycleAspectRatio}
                streamHealthMap={streamHealthMap}
                onUpdateStreamHealth={handleUpdateStreamHealth}
                videoRef={videoRef}
                isMuted={isMuted}
                onToggleMute={() => setIsMuted((m) => !m)}
                volume={volume}
                onChangeVolume={(val) => {
                  setVolume(val);
                  if (val > 0 && isMuted) setIsMuted(false);
                }}
                viewerCount={viewerCount}
                uiLang={uiLang}
                channels={playerQuickChannels}
                onSelectChannel={(ch) => tuneChannel(ch, false)}
              />
            </div>

            {showGuide && (
              <div className="w-full lg:w-[400px] xl:w-[440px] shrink-0 h-[560px] lg:h-[calc(100vh-7rem)]">
                <ChannelGuide
                  channels={channels}
                  totalCount={totalCount}
                  availableCount={availableCount}
                  unavailableCount={unavailableCount}
                  hasMore={hasMore}
                  isLoading={isLoading}
                  selectedChannelId={currentChannel?.id ?? null}
                  onSelectChannel={(ch) => tuneChannel(ch, false)}
                  onLoadMore={handleLoadMore}
                  searchQuery={searchQuery}
                  onChangeSearch={setSearchQuery}
                  searchInputRef={searchInputRef}
                  selectedCountry={selectedCountry}
                  onChangeCountry={setSelectedCountry}
                  countries={countries}
                  selectedLanguage={selectedLanguage}
                  onChangeLanguage={setSelectedLanguage}
                  languages={languages}
                  selectedCategory={selectedCategory}
                  onChangeCategory={setSelectedCategory}
                  categories={categories}
                  availability={availability}
                  onChangeAvailability={setAvailability}
                  favoritesOnly={favoritesOnly}
                  onToggleFavoritesOnly={() => setFavoritesOnly((f) => !f)}
                  favoriteIds={favoriteIds}
                  onToggleFavoriteById={handleToggleFavoriteById}
                  onResetFilters={handleResetFilters}
                  layoutMode="sidebar"
                  uiLang={uiLang}
                  hideFiltersOnMobile={mobileChannelsOnly}
                />
              </div>
            )}
          </div>
        )}
      </main>

      {/* Mobile-Only Floating Channels-Only Drawer (shows ONLY channels, no filters) */}
      {mobileChannelsOnly && viewMode === 'tv' && (
        <div
          className="fixed inset-x-0 bottom-0 top-[34vh] z-40 md:hidden bg-[#0E1118] border-t border-slate-700 rounded-t-2xl shadow-2xl flex flex-col overflow-hidden"
          role="dialog"
          aria-label={t.channelsOnlyTitle}
          data-testid="mobile-channels-only-sheet"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-[#131720]">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <span>{t.channelsOnlyTitle}</span>
              <span className="text-xs font-mono-tabular text-sky-400">
                ({formatUiNumber(channels.length, uiLang)})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileChannelsOnly(false)}
              aria-label={t.close}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70 pb-20">
            {channels.map((ch) => {
              const isSelected = ch.id === currentChannel?.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    tuneChannel(ch, false);
                    setMobileChannelsOnly(false);
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                    isSelected
                      ? 'bg-sky-500/15'
                      : ch.isAvailable
                        ? 'hover:bg-slate-800/50'
                        : 'opacity-55'
                  }`}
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
                    <div className="text-sm font-medium text-slate-100 truncate">
                      {ch.name}
                      {ch.nativeName && (
                        <span className="ml-1.5 text-xs text-sky-300/85 font-normal">
                          {ch.nativeName}
                        </span>
                      )}
                    </div>
                  </div>
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      ch.isAvailable ? 'bg-emerald-400' : 'bg-red-500'
                    }`}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Mobile-Only Floating Three-Line Button at Footer Right Side */}
      <button
        type="button"
        onClick={() => setMobileChannelsOnly((v) => !v)}
        aria-label={mobileChannelsOnly ? t.showFiltersAria : t.showChannelsOnlyAria}
        aria-expanded={mobileChannelsOnly}
        data-testid="mobile-floating-channels-btn"
        className="md:hidden fixed bottom-4 right-4 z-50 w-12 h-12 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 shadow-xl shadow-black/50 flex items-center justify-center transition-transform active:scale-95 border border-sky-300/40"
      >
        {mobileChannelsOnly ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
      </button>

      {/* Footer with Copyright, Made In Odisha & Non-Hosting Disclaimer */}
      <footer className="border-t border-slate-800/80 bg-[#0E1118] px-4 sm:px-6 py-4 text-xs text-slate-400">
        <div className="max-w-[1680px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-left">
          <div className="font-medium text-slate-300">
            © {currentYear} | {uiLang === 'or' ? 'ଅଉରାଡିଟିଏଚ୍' : 'AuraDTH'} | {t.madeInOdisha}
          </div>
          <p className="text-slate-400 max-w-3xl">{t.disclaimer}</p>
        </div>
      </footer>

      <ShortcutsModal
        open={showShortcutsModal}
        onClose={() => setShowShortcutsModal(false)}
        uiLang={uiLang}
      />

      <EmbedModal
        open={showEmbedModal}
        onClose={() => setShowEmbedModal(false)}
        channel={currentChannel}
        uiLang={uiLang}
      />
    </div>
  );
}
