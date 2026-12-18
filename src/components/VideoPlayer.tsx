import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Activity,
  AlertCircle,
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Info,
  Maximize2,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  PictureInPicture2,
  Play,
  Radio,
  RefreshCw,
  Share2,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AspectRatioMode, ChannelRecord, StreamHealth } from '../types/iptv';
import {
  formatChannelNum,
  formatUiNumber,
  formatVideoQuality,
  getUiStrings,
  type UiLang,
} from '../i18n/translations';
import { buildChannelRoutePath } from '../utils/iptvData';
import { ChannelLogo } from './ChannelLogo';

interface VideoPlayerProps {
  channel: ChannelRecord | null;
  activeStreamIndex: number;
  onSelectStreamIndex: (idx: number) => void;
  onChannelStep: (dir: 1 | -1) => void;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  showGuide: boolean;
  onToggleGuide: () => void;
  showOsd: boolean;
  onToggleOsd: () => void;
  numericBuffer: string;
  aspectRatio: AspectRatioMode;
  onCycleAspectRatio: () => void;
  streamHealthMap: Record<string, StreamHealth>;
  onUpdateStreamHealth: (url: string, health: StreamHealth) => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isMuted: boolean;
  onToggleMute: () => void;
  volume: number;
  onChangeVolume: (v: number) => void;
  viewerCount: number;
  uiLang: UiLang;
  isEmbed?: boolean;
  channels?: ChannelRecord[];
  onSelectChannel?: (ch: ChannelRecord) => void;
}

function buildProxyUrl(url: string, referrer: string | null, userAgent: string | null): string {
  const params = new URLSearchParams({ url });
  if (referrer) params.set('ref', referrer);
  if (userAgent) params.set('ua', userAgent);
  return `/api/proxy/stream?${params.toString()}`;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  channel,
  activeStreamIndex,
  onSelectStreamIndex,
  onChannelStep,
  isFavorite,
  onToggleFavorite,
  showGuide,
  onToggleGuide,
  showOsd,
  onToggleOsd,
  numericBuffer,
  aspectRatio,
  onCycleAspectRatio,
  streamHealthMap,
  onUpdateStreamHealth,
  videoRef,
  isMuted,
  onToggleMute,
  volume,
  onChangeVolume,
  viewerCount,
  uiLang,
  isEmbed = false,
  channels = [],
  onSelectChannel,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const volumeBarRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const revealedOnTouchRef = useRef(false);
  const fsRailRef = useRef<HTMLDivElement | null>(null);
  const fsRailScrollRef = useRef<HTMLDivElement | null>(null);
  const fsRailToggleRef = useRef<HTMLButtonElement | null>(null);
  const dismissedRailOnTapRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [hasStartedPlayback, setHasStartedPlayback] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showFullscreenChannels, setShowFullscreenChannels] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [needsUserUnmute, setNeedsUserUnmute] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [isControlsVisible, setIsControlsVisible] = useState(true);
  const [isDraggingVolume, setIsDraggingVolume] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [hideWatermarkInFs, setHideWatermarkInFs] = useState(false);

  const t = getUiStrings(uiLang);

  const activeStream =
    channel && channel.streams.length > 0
      ? channel.streams[activeStreamIndex] || channel.streams[0]
      : null;

  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (!active) {
        setShowFullscreenChannels(false);
        try {
          (screen.orientation as { unlock?: () => void })?.unlock?.();
        } catch {
          // ignore
        }
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Mouse wheel horizontal scrolling inside fullscreen channel rail
  useEffect(() => {
    const el = fsRailScrollRef.current;
    if (!isFullscreen || !showFullscreenChannels || !el) return;
    const onWheel = (e: WheelEvent) => {
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (delta !== 0) {
        e.preventDefault();
        e.stopPropagation();
        el.scrollLeft += delta;
        resetIdleTimer();
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [isFullscreen, showFullscreenChannels]);

  // Dismiss fullscreen channel rail when clicking/tapping outside it
  useEffect(() => {
    if (!isFullscreen || !showFullscreenChannels) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (fsRailRef.current?.contains(target) || fsRailToggleRef.current?.contains(target)) {
        return;
      }
      dismissedRailOnTapRef.current = true;
      setShowFullscreenChannels(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [isFullscreen, showFullscreenChannels]);

  // Idle auto-hide controls in both fullscreen and normal mode
  const resetIdleTimer = () => {
    setIsControlsVisible(true);
    if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    idleTimerRef.current = window.setTimeout(() => {
      setIsControlsVisible(false);
    }, 2600);
  };

  useEffect(() => {
    resetIdleTimer();
    return () => {
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    };
  }, [channel?.id, isFullscreen]);

  // Controls only appear once a channel actually starts playing
  const canShowPlayerControls = Boolean(
    channel && channel.isAvailable && (hasStartedPlayback || isPlaying) && !playbackError
  );
  const showOverlayControls =
    (isControlsVisible || !isPlaying || showFullscreenChannels) && canShowPlayerControls;

  // Sync mute & volume to <video>
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!needsUserUnmute) {
      video.muted = isMuted;
    }
    video.volume = Math.max(0, Math.min(1, volume));
  }, [isMuted, volume, needsUserUnmute, videoRef]);

  // Core automatic HLS / stream loader (auto direct + seamless proxy fallback)
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    setPlaybackError(null);
    setNeedsUserUnmute(false);
    setHasStartedPlayback(false);
    setIsPlaying(false);

    if (!channel || !channel.isAvailable || !activeStream) {
      video.removeAttribute('src');
      video.load();
      setIsBuffering(false);
      return;
    }

    const streamUrl = activeStream.url;
    const requiresProxyImmediately =
      streamUrl.startsWith('http://') ||
      Boolean(activeStream.referrer) ||
      Boolean(activeStream.userAgent);

    let usingProxy = requiresProxyImmediately;
    let triedFallback = false;
    let cancelled = false;

    const attemptPlay = () => {
      video.muted = isMuted;
      video.play().catch(() => {
        if (cancelled) return;
        // Browser autoplay policy blocked unmuted initial load; start muted and offer 1-click unmute
        if (!isMuted) {
          video.muted = true;
          setNeedsUserUnmute(true);
          video.play().catch(() => {});
        }
      });
    };

    const loadSource = (useProxy: boolean) => {
      if (cancelled) return;
      usingProxy = useProxy;
      setIsBuffering(true);
      setPlaybackError(null);
      onUpdateStreamHealth(streamUrl, 'checking');

      const resolvedUrl = useProxy
        ? buildProxyUrl(streamUrl, activeStream.referrer, activeStream.userAgent)
        : streamUrl;

      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }

      const looksLikeMp4 = /\.(mp4|webm|ogg)(\?|$)/i.test(streamUrl);

      if (!looksLikeMp4 && Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: true,
          backBufferLength: 30,
          manifestLoadingTimeOut: 12000,
          fragLoadingTimeOut: 15000,
        });
        hlsRef.current = hls;

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (cancelled) return;
          setIsBuffering(false);
          onUpdateStreamHealth(streamUrl, 'live');
          attemptPlay();
        });

        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (cancelled || !data.fatal) return;
          if (!usingProxy && !triedFallback) {
            triedFallback = true;
            loadSource(true);
            return;
          }
          setIsBuffering(false);
          setIsPlaying(false);
          onUpdateStreamHealth(streamUrl, 'offline');
          setPlaybackError(t.streamErrorDesc);
          hls.destroy();
        });

        hls.loadSource(resolvedUrl);
        hls.attachMedia(video);
      } else if (video.canPlayType('application/vnd.apple.mpegurl') || looksLikeMp4) {
        video.src = resolvedUrl;
        video.load();
        attemptPlay();
        if (!cancelled) {
          setIsBuffering(false);
          onUpdateStreamHealth(streamUrl, 'live');
        }
      } else {
        setIsBuffering(false);
        setPlaybackError(t.streamErrorDesc);
      }
    };

    loadSource(requiresProxyImmediately);

    return () => {
      cancelled = true;
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel?.id, activeStream?.url, retryToken]);

  const handleTogglePlay = () => {
    const video = videoRef.current;
    if (!video || !channel?.isAvailable) return;
    resetIdleTimer();
    if (video.paused) {
      if (needsUserUnmute && !isMuted) {
        video.muted = false;
        setNeedsUserUnmute(false);
      }
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  };

  const handleUnmuteGesture = () => {
    const video = videoRef.current;
    setNeedsUserUnmute(false);
    if (isMuted) onToggleMute();
    if (video) {
      video.muted = false;
      video.play().catch(() => {});
    }
    resetIdleTimer();
  };

  // Auto Picture-in-Picture when switching tabs or minimizing browser
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !channel || !channel.isAvailable) return;

    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: channel.name,
          artist: channel.countryName,
          album: 'AuraDTH Live TV',
          artwork: channel.logo ? [{ src: channel.logo, sizes: '256x256', type: 'image/png' }] : [],
        });
        navigator.mediaSession.setActionHandler(
          'enterpictureinpicture' as MediaSessionAction,
          () => {
            if (
              document.pictureInPictureEnabled &&
              !document.pictureInPictureElement &&
              !video.paused
            ) {
              video.requestPictureInPicture().catch(() => {});
            }
          }
        );
      } catch {
        // MediaSession Auto-PiP unsupported in older browsers
      }
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (
          document.pictureInPictureEnabled &&
          !document.pictureInPictureElement &&
          !video.paused &&
          !video.ended &&
          video.readyState >= 2
        ) {
          video.requestPictureInPicture().catch(() => {});
        }
      } else if (document.visibilityState === 'visible') {
        if (document.pictureInPictureElement === video) {
          document.exitPictureInPicture().catch(() => {});
        }
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [channel, videoRef]);

  const handleToggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    resetIdleTimer();
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
        if (window.innerWidth < 900) {
          try {
            await (screen.orientation as { lock?: (o: string) => Promise<void> })?.lock?.(
              'landscape'
            );
          } catch {
            // CSS rotation fallback handles horizontal mobile fullscreen when OS locks fail
          }
        }
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial
    }
  };

  const handleTogglePiP = async () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled) {
        await video.requestPictureInPicture();
      }
    } catch {
      // Ignore PiP failure
    }
  };

  const handleShareChannel = async () => {
    if (!channel) return;
    const shareUrl = `${window.location.origin}${buildChannelRoutePath(channel, false)}`;
    const shareText = `Watch ${channel.name} on AuraDTH ${shareUrl} | Made in Odisha`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${channel.name} | AuraDTH`,
          text: shareText,
        });
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleProbeStream = async (url: string, ref: string | null, ua: string | null) => {
    onUpdateStreamHealth(url, 'checking');
    try {
      const params = new URLSearchParams({ url });
      if (ref) params.set('ref', ref);
      if (ua) params.set('ua', ua);
      const res = await fetch(`/api/iptv/probe?${params.toString()}`, {
        headers: { Accept: 'application/json' },
      });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && ct.includes('application/json')) {
        const data = (await res.json()) as { ok: boolean };
        onUpdateStreamHealth(url, data.ok ? 'live' : 'offline');
        return;
      }
      // Static hosting fallback probe
      const directRes = await fetch(url, { method: 'GET', mode: 'cors' });
      onUpdateStreamHealth(url, directRes.ok ? 'live' : 'offline');
    } catch {
      onUpdateStreamHealth(url, 'offline');
    }
  };

  // Custom sleek volume bar pointer interaction
  const updateVolumeFromClientX = (clientX: number) => {
    const bar = volumeBarRef.current;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const rounded = Number(ratio.toFixed(2));
    setNeedsUserUnmute(false);
    onChangeVolume(rounded);
  };

  useEffect(() => {
    if (!isDraggingVolume) return;
    const onMove = (e: PointerEvent) => updateVolumeFromClientX(e.clientX);
    const onUp = () => setIsDraggingVolume(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isDraggingVolume]);

  const videoFitClass =
    aspectRatio === 'cover'
      ? 'object-cover'
      : aspectRatio === 'fill'
        ? 'object-fill'
        : 'object-contain';

  const currentHealth: StreamHealth = activeStream
    ? streamHealthMap[activeStream.url] || 'unknown'
    : 'unknown';

  const effectiveVolume = isMuted || needsUserUnmute ? 0 : volume;
  const formattedChNum = channel ? formatChannelNum(channel.channelNumber, uiLang) : '---';
  const availableQuickChannels = channels.filter((c) => c.isAvailable).slice(0, 60);

  const handleTouchStartStage = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!isControlsVisible) {
      revealedOnTouchRef.current = true;
    }
    resetIdleTimer();
    if (!isFullscreen || e.touches.length !== 1) return;
    const target = e.target as Node | null;
    if (target && fsRailRef.current?.contains(target)) {
      touchStartRef.current = null;
      return;
    }
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleVideoClick = () => {
    if (dismissedRailOnTapRef.current) {
      dismissedRailOnTapRef.current = false;
      resetIdleTimer();
      return;
    }
    if (revealedOnTouchRef.current) {
      revealedOnTouchRef.current = false;
      resetIdleTimer();
      return;
    }
    handleTogglePlay();
  };

  const handleTouchEndStage = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!isFullscreen || !touchStartRef.current || e.changedTouches.length !== 1) return;
    const start = touchStartRef.current;
    const end = e.changedTouches[0];
    touchStartRef.current = null;

    const isPortraitRotated =
      typeof window !== 'undefined' && window.innerWidth < 900 && window.innerHeight > window.innerWidth;
    // In portrait CSS-rotated 90deg mode, swiping up from bottom of horizontal view moves left-to-right (+X) or bottom-to-top (-Y)
    const swipeUpDelta = isPortraitRotated
      ? Math.max(start.y - end.clientY, end.clientX - start.x)
      : start.y - end.clientY;
    const swipeDownDelta = isPortraitRotated
      ? Math.max(end.clientY - start.y, start.x - end.clientX)
      : end.clientY - start.y;

    if (swipeUpDelta > 36) {
      setShowFullscreenChannels(true);
      resetIdleTimer();
    } else if (swipeDownDelta > 48 && showFullscreenChannels) {
      setShowFullscreenChannels(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Main 16:9 DTH Screen Container */}
      <div
        ref={containerRef}
        onMouseMove={resetIdleTimer}
        onMouseEnter={resetIdleTimer}
        onMouseLeave={() => {
          if (isPlaying && !playbackError && !showFullscreenChannels) setIsControlsVisible(false);
        }}
        className={`auradth-player-stage relative w-full aspect-video bg-black overflow-hidden select-none outline-none ${
          isFullscreen
            ? 'rounded-none border-0 shadow-none'
            : 'rounded-xl border border-slate-800/90 shadow-2xl'
        } ${!showOverlayControls && isFullscreen ? 'cursor-none' : ''}`}
      >
        <div
          className="auradth-fs-rotator relative w-full h-full outline-none"
          onTouchStart={handleTouchStartStage}
          onTouchEnd={handleTouchEndStage}
        >
        <video
          ref={videoRef}
          className={`w-full h-full ${videoFitClass} bg-black outline-none`}
          playsInline
          onClick={handleVideoClick}
          onPlay={() => {
            setIsPlaying(true);
            setHasStartedPlayback(true);
            setIsBuffering(false);
          }}
          onPause={() => setIsPlaying(false)}
          onWaiting={() => setIsBuffering(true)}
          onPlaying={() => {
            setIsBuffering(false);
            setHasStartedPlayback(true);
            setIsPlaying(true);
          }}
          onError={() => {
            if (activeStream) {
              setIsBuffering(false);
              onUpdateStreamHealth(activeStream.url, 'offline');
            }
          }}
        />

        {/* Blended Top-Left AuraDTH Watermark (always visible normally & fixed in embed; hideable only in fullscreen) */}
        {channel && channel.isAvailable && (isEmbed || !isFullscreen || !hideWatermarkInFs) && (
          isEmbed ? (
            <a
              href={`https://auradth.cv${buildChannelRoutePath(channel, false)}`}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="player-watermark"
              className="absolute top-2.5 left-3 sm:top-3 sm:left-3.5 z-20 flex items-center gap-1.5 opacity-60 hover:opacity-90 transition-opacity select-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
            >
              <img src="/favicon.svg" alt="" className="w-3.5 h-3.5 rounded-[3px]" />
              <span className="text-[11px] font-semibold tracking-tight text-white/85">AuraDTH</span>
            </a>
          ) : (
            <div
              data-testid="player-watermark"
              aria-hidden="true"
              className="absolute top-2.5 left-3 sm:top-3 sm:left-3.5 z-20 flex items-center gap-1.5 opacity-55 pointer-events-none select-none mix-blend-screen drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
            >
              <img src="/favicon.svg" alt="" className="w-3.5 h-3.5 rounded-[3px]" />
              <span className="text-[11px] font-semibold tracking-tight text-white/80">AuraDTH</span>
            </div>
          )
        )}

        {/* DTH Numeric Remote Entry OSD */}
        {numericBuffer && (
          <div
            className="absolute top-5 right-5 z-30 px-4 py-2 rounded-lg bg-[#0B0D12]/90 border border-sky-500/60 shadow-lg"
            aria-live="polite"
          >
            <div className="text-[11px] text-sky-400 font-medium">{t.channelShort}</div>
            <div className="text-2xl font-mono-tabular font-bold tracking-wider text-white">
              {t.channelShort} {numericBuffer.padEnd(3, '_')}
            </div>
          </div>
        )}

        {/* Top-left Signal Status + WebRTC Watching Pill (auto-hides on mouse idle) */}
        {channel && channel.isAvailable && !playbackError && (
          <div
            className={`absolute left-3 sm:left-3.5 z-20 flex items-center gap-2 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg bg-[#0B0D12]/80 border border-slate-700/70 backdrop-blur-md text-xs transition-opacity duration-300 ${
              isEmbed || !isFullscreen || !hideWatermarkInFs ? 'top-8 sm:top-9' : 'top-3 sm:top-4'
            } ${showOverlayControls ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                currentHealth === 'live'
                  ? 'bg-emerald-400'
                  : currentHealth === 'offline'
                    ? 'bg-red-500'
                    : 'bg-amber-400 animate-pulse'
              }`}
              aria-hidden="true"
            />
            <span className="font-medium text-slate-100">
              {currentHealth === 'offline'
                ? t.offline
                : isBuffering
                  ? t.tuning
                  : t.live}
            </span>
            {activeStream?.quality && (
              <>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="font-mono-tabular text-sky-300">
                  {formatVideoQuality(activeStream.quality, uiLang)}
                </span>
              </>
            )}
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 text-slate-200 font-mono-tabular">
              <Eye className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
              {t.watchingCount(viewerCount)}
            </span>
          </div>
        )}

        {/* One-Click Unmute Pill when browser autoplay policy temporarily muted initial load */}
        {needsUserUnmute && channel?.isAvailable && !playbackError && (
          <button
            type="button"
            onClick={handleUnmuteGesture}
            className="absolute top-3 right-3 sm:top-4 sm:right-4 z-20 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold shadow-lg transition-colors"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>{uiLang === 'or' ? 'ଅଡିଓ ଚାଲୁ କରନ୍ତୁ' : 'Unmute Audio'}</span>
          </button>
        )}

        {/* Standby Scrollable Pick-a-Channel Screen (heading scrolls naturally with compact channel boxes) */}
        {!channel && (
          <div
            data-testid="standby-scroll-container"
            className="absolute inset-0 overflow-y-auto bg-gradient-to-br from-[#0B0E16] via-[#0F1522] to-[#0B0D12] p-5 sm:p-6"
          >
            <div className="min-h-full w-full max-w-2xl mx-auto flex flex-col items-center justify-center py-3 text-center">
              <div className="w-12 h-12 rounded-2xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center mb-3 shadow-lg shadow-sky-500/10 shrink-0">
                <img src="/favicon.svg" alt="AuraDTH" className="w-7 h-7 rounded" />
              </div>
              <h2 className="text-lg sm:text-xl font-semibold text-white tracking-tight">
                {t.selectChannelTitle}
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 max-w-md mt-1">
                {t.quickPickLabel}
              </p>

              {availableQuickChannels.length > 0 && onSelectChannel && (
                <div
                  data-testid="standby-channel-grid"
                  className="mt-5 w-full max-w-xl flex flex-wrap items-center justify-center gap-2"
                >
                  {availableQuickChannels.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      title={`${formatChannelNum(ch.channelNumber, uiLang)} · ${ch.name}`}
                      onClick={() => onSelectChannel(ch)}
                      className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#151B28]/90 hover:bg-sky-500/20 border border-slate-700/80 hover:border-sky-400/60 text-xs font-medium text-slate-100 transition-all duration-150 active:scale-[0.98]"
                    >
                      <ChannelLogo src={ch.logo} name={ch.name} available size="sm" />
                      <span className="truncate max-w-[140px]">{ch.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {channel && !channel.isAvailable && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0D1017]/95 p-6 pb-14 text-center">
            <div className="w-11 h-11 rounded-full bg-red-500/15 border border-red-500/40 flex items-center justify-center mb-3">
              <AlertCircle className="w-6 h-6 text-red-400" />
            </div>
            <div className="text-xs font-mono-tabular text-red-400 mb-1">
              {t.channelShort} {formattedChNum} · {t.unavailable}
            </div>
            <h2 className="text-xl font-semibold text-slate-100">
              {channel.name}
              {channel.nativeName && (
                <span className="ml-2 text-slate-400 font-normal">{channel.nativeName}</span>
              )}
            </h2>
            <p className="text-sm text-slate-400 max-w-md mt-1.5">
              {channel.isClosed ? t.closedChannelDesc : t.unavailableChannelDesc}
            </p>
            <div className="mt-4">
              <button
                type="button"
                onClick={() => onChannelStep(1)}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-sm font-semibold transition-colors"
              >
                <SkipForward className="w-4 h-4" />
                {t.nextAvailableBtn}
              </button>
            </div>
          </div>
        )}

        {channel && channel.isAvailable && playbackError && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/85 backdrop-blur-sm px-4 pt-4 pb-14 sm:p-6 sm:pb-16 text-center">
            <AlertCircle className="w-7 h-7 sm:w-10 sm:h-10 text-red-400 mb-2 sm:mb-3" />
            <h3 className="text-sm sm:text-base font-semibold text-slate-100">
              {t.streamErrorTitle}
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 max-w-md mt-1 line-clamp-2">
              {playbackError}
            </p>
            <div className="mt-3 sm:mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setRetryToken((tk) => tk + 1)}
                className="flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium transition-colors whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {t.retryStream}
              </button>
              {channel.streams.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    onSelectStreamIndex((activeStreamIndex + 1) % channel.streams.length)
                  }
                  className="flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <Radio className="w-3.5 h-3.5" />
                  {t.tryNextStream(
                    ((activeStreamIndex + 1) % channel.streams.length) + 1,
                    channel.streams.length
                  )}
                </button>
              )}
            </div>
          </div>
        )}

        {/* DTH Channel Info Banner (OSD) — auto-hides with mouse idle */}
        {channel && showOsd && channel.isAvailable && !playbackError && !isEmbed && (
          <div
            className={`hidden sm:block absolute left-4 right-4 bottom-16 z-20 rounded-xl bg-[#0B0D12]/88 border border-slate-700/80 backdrop-blur-md px-4 py-3 shadow-2xl transition-opacity duration-300 ${
              showOverlayControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <ChannelLogo
                  src={channel.logo}
                  name={channel.name}
                  available={channel.isAvailable}
                  size="md"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="font-mono-tabular font-semibold text-sky-400">
                      {t.channelShort} {formattedChNum}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {channel.countryFlag} {channel.countryName}
                    </span>
                    {channel.languageNames.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-200">{channel.languageNames.join(', ')}</span>
                      </>
                    )}
                    {channel.categories.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{channel.categories.join(', ')}</span>
                      </>
                    )}
                  </div>
                  <div className="flex items-baseline gap-2.5 mt-0.5 truncate">
                    <h2 className="text-base sm:text-lg font-semibold text-white truncate">
                      {channel.name}
                    </h2>
                    {channel.nativeName && (
                      <span className="text-sm sm:text-base text-sky-200/90 truncate">
                        {channel.nativeName}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="hidden sm:flex items-center gap-2 shrink-0 text-xs">
                <span className="font-medium text-emerald-400">
                  {t.streamsCountLabel(channel.streams.length)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Fullscreen Horizontal Swipe-Up Channel Rail (mouse wheel scrollable, stays open while scrolling) */}
        {isFullscreen && showFullscreenChannels && availableQuickChannels.length > 0 && (
          <div
            ref={fsRailRef}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-x-0 bottom-14 z-30 px-3 sm:px-5 pb-2 transition-all duration-200"
            data-testid="fullscreen-channel-rail"
          >
            <div className="rounded-xl bg-[#0B0D12]/92 border border-slate-700/80 backdrop-blur-md p-2.5 shadow-2xl">
              <div className="flex items-center justify-between px-1 pb-2 text-[11px] font-medium text-slate-300">
                <span>{t.channelsOnlyTitle}</span>
                <button
                  type="button"
                  onClick={() => setShowFullscreenChannels(false)}
                  aria-label={t.close}
                  className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div
                ref={fsRailScrollRef}
                className="flex items-center gap-2 overflow-x-auto overflow-y-hidden no-scrollbar pb-0.5 scroll-smooth"
              >
                {availableQuickChannels.map((ch) => {
                  const active = ch.id === channel?.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => {
                        if (onSelectChannel) onSelectChannel(ch);
                        setShowFullscreenChannels(false);
                      }}
                      className={`w-36 shrink-0 flex items-center gap-2 px-2.5 py-2 rounded-lg border text-left transition-colors ${
                        active
                          ? 'bg-sky-500/20 border-sky-400 text-white'
                          : 'bg-[#131720]/90 border-slate-800 text-slate-200 hover:border-slate-600'
                      }`}
                    >
                      <ChannelLogo src={ch.logo} name={ch.name} available={ch.isAvailable} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-mono-tabular text-sky-400">
                          {formatChannelNum(ch.channelNumber, uiLang)}
                        </div>
                        <div className="text-xs font-medium truncate">{ch.name}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Custom Modern Player Control Bar (shown ONLY after channel playback starts) */}
        {canShowPlayerControls && (
        <div
          data-testid="player-control-bar"
          className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-3 sm:px-4 pt-8 pb-2.5 flex items-center justify-between gap-2 transition-opacity duration-300 ${
            showOverlayControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          {/* Left Controls: Play/Pause, Desktop Channel Zap, Modern Volume Control */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTogglePlay}
              disabled={!channel?.isAvailable}
              aria-label={isPlaying ? 'Pause stream' : 'Play stream'}
              className="p-2 rounded-lg text-slate-100 hover:bg-white/15 disabled:opacity-40 transition-colors"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>

            {/* Desktop Channel Up/Down (hidden on mobile; placed under player on mobile) */}
            {!isEmbed && (
              <div className="hidden sm:flex items-center bg-slate-900/85 border border-slate-700/70 rounded-lg backdrop-blur-sm">
                <button
                  type="button"
                  onClick={() => onChannelStep(-1)}
                  aria-label="Previous channel"
                  className="p-1.5 text-slate-200 hover:text-sky-400 hover:bg-white/5 rounded-l-lg transition-colors"
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
                <span className="px-2.5 text-xs font-mono-tabular text-slate-200 border-x border-slate-700/70">
                  {formattedChNum}
                </span>
                <button
                  type="button"
                  onClick={() => onChannelStep(1)}
                  aria-label="Next channel"
                  className="p-1.5 text-slate-200 hover:text-sky-400 hover:bg-white/5 rounded-r-lg transition-colors"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Sleek Custom Volume Control */}
            <div className="flex items-center gap-2 ml-0.5 group/vol">
              <button
                type="button"
                onClick={() => {
                  setNeedsUserUnmute(false);
                  onToggleMute();
                }}
                aria-label={effectiveVolume === 0 ? 'Unmute' : 'Mute'}
                className="p-2 rounded-lg text-slate-200 hover:bg-white/15 transition-colors"
              >
                {effectiveVolume === 0 ? (
                  <VolumeX className="w-4 h-4 text-red-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-sky-300" />
                )}
              </button>

              <div
                ref={volumeBarRef}
                role="slider"
                tabIndex={0}
                aria-label="Volume"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(effectiveVolume * 100)}
                onPointerDown={(e) => {
                  setIsDraggingVolume(true);
                  updateVolumeFromClientX(e.clientX);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    onChangeVolume(Math.min(1, Number((volume + 0.1).toFixed(2))));
                  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                    e.preventDefault();
                    onChangeVolume(Math.max(0, Number((volume - 0.1).toFixed(2))));
                  }
                }}
                className="hidden sm:flex items-center w-24 h-6 cursor-pointer touch-none"
              >
                <div className="relative w-full h-1.5 rounded-full bg-white/20 overflow-visible">
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-sky-500 to-sky-300"
                    style={{ width: `${Math.round(effectiveVolume * 100)}%` }}
                  />
                  <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-md ring-2 ring-sky-400/70 transition-transform group-hover/vol:scale-110"
                    style={{ left: `${Math.round(effectiveVolume * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Center Fullscreen Horizontal Rail Trigger */}
          {isFullscreen && availableQuickChannels.length > 0 && (
            <button
              ref={fsRailToggleRef}
              type="button"
              onClick={() => setShowFullscreenChannels((s) => !s)}
              aria-label={t.swipeUpChannels}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/80 border border-slate-700/70 text-[11px] text-slate-200 hover:text-sky-300 transition-colors whitespace-nowrap"
            >
              <ChevronUp className={`w-3.5 h-3.5 transition-transform ${showFullscreenChannels ? 'rotate-180' : ''}`} />
              <span>{t.channelsOnlyTitle}</span>
            </button>
          )}

          {/* Right Controls: Aspect Ratio, Favorite, Info, Guide, PiP, Fullscreen */}
          <div className="flex items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={onCycleAspectRatio}
              aria-label="Cycle aspect ratio"
              className="hidden sm:inline-flex px-2.5 py-1 rounded-lg bg-slate-900/75 border border-slate-700/70 text-[11px] font-medium text-slate-200 hover:text-sky-300 transition-colors capitalize whitespace-nowrap shrink-0"
            >
              {aspectRatio}
            </button>

            {!isEmbed && (
              <>
                <button
                  type="button"
                  onClick={onToggleFavorite}
                  disabled={!channel}
                  aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                  className={`p-2 rounded-lg transition-colors disabled:opacity-40 ${
                    isFavorite ? 'text-amber-400 bg-amber-400/10' : 'text-slate-200 hover:bg-white/15'
                  }`}
                >
                  <Bookmark className={`w-4 h-4 ${isFavorite ? 'fill-amber-400' : ''}`} />
                </button>

                <button
                  type="button"
                  onClick={onToggleOsd}
                  aria-label="Toggle channel info banner"
                  className={`hidden sm:inline-flex p-2 rounded-lg transition-colors ${
                    showOsd ? 'text-sky-400 bg-sky-400/10' : 'text-slate-200 hover:bg-white/15'
                  }`}
                >
                  <Info className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onToggleGuide}
                  aria-label={showGuide ? t.hideGuide : t.showGuide}
                  className={`hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    showGuide
                      ? 'text-sky-300 bg-sky-500/15 border border-sky-500/30'
                      : 'text-slate-200 hover:bg-white/10 border border-slate-700/70'
                  }`}
                >
                  {showGuide ? (
                    <PanelRightClose className="w-3.5 h-3.5" />
                  ) : (
                    <PanelRightOpen className="w-3.5 h-3.5" />
                  )}
                  <span>{uiLang === 'or' ? 'ଗାଇଡ୍' : 'Guide'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleTogglePiP}
              disabled={!channel?.isAvailable}
              aria-label="Picture in Picture"
              className="hidden sm:inline-flex p-2 rounded-lg text-slate-200 hover:bg-white/15 disabled:opacity-40 transition-colors"
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>

            {!isEmbed && isFullscreen && (
              <button
                type="button"
                onClick={() => setHideWatermarkInFs((h) => !h)}
                aria-label={hideWatermarkInFs ? t.showWatermark : t.hideWatermark}
                data-testid="toggle-watermark-btn"
                className={`p-2 rounded-lg transition-colors ${
                  hideWatermarkInFs
                    ? 'text-slate-400 hover:bg-white/15'
                    : 'text-sky-300 bg-sky-400/10 hover:bg-sky-400/20'
                }`}
              >
                {hideWatermarkInFs ? (
                  <Eye className="w-4 h-4" />
                ) : (
                  <EyeOff className="w-4 h-4" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              className="p-2 rounded-lg text-slate-200 hover:bg-white/15 transition-colors"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </div>
        )}
        </div>
      </div>

      {/* Mobile-Only Channel Number & Up/Down Zapper Bar UNDER the player (after playback starts) */}
      {!isEmbed && canShowPlayerControls && (
        <div
          className="flex sm:hidden items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#131720] border border-slate-800"
          data-testid="mobile-zapper-bar"
        >
          <button
            type="button"
            onClick={() => onChannelStep(-1)}
            aria-label="Previous channel"
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B0D12] border border-slate-700 text-xs font-medium text-slate-200 active:bg-slate-800"
          >
            <ChevronUp className="w-4 h-4 text-sky-400" />
            <span>{uiLang === 'or' ? 'ପୂର୍ବ' : 'Prev'}</span>
          </button>

          <span
            className="px-4 py-1.5 rounded-lg bg-[#0B0D12] border border-slate-800 text-sm font-mono-tabular font-bold text-sky-400"
            data-testid="mobile-channel-number"
          >
            {formattedChNum}
          </span>

          <button
            type="button"
            onClick={() => onChannelStep(1)}
            aria-label="Next channel"
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B0D12] border border-slate-700 text-xs font-medium text-slate-200 active:bg-slate-800"
          >
            <span>{uiLang === 'or' ? 'ପର' : 'Next'}</span>
            <ChevronDown className="w-4 h-4 text-sky-400" />
          </button>
        </div>
      )}

      {/* Channel Info & Multi-Stream (.m3u8) Switcher Deck (hidden in Embed mode) */}
      {channel && !isEmbed && (
        <div className="rounded-xl bg-[#131720] border border-slate-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <ChannelLogo
                src={channel.logo}
                name={channel.name}
                available={channel.isAvailable}
                size="md"
              />
              <div className="min-w-0">
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="font-mono-tabular text-xs font-semibold text-sky-400">
                    {t.channelShort} {formattedChNum}
                  </span>
                  <h1 className="text-base sm:text-lg font-semibold text-slate-100 truncate">
                    {channel.name}
                  </h1>
                  {channel.nativeName && (
                    <span className="text-sm text-sky-200/90 truncate">{channel.nativeName}</span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-400 flex-wrap mt-0.5">
                  <span>
                    {channel.countryFlag} {channel.countryName}
                  </span>
                  {channel.languageNames.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-300">{channel.languageNames.join(', ')}</span>
                    </>
                  )}
                  {channel.categories.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{channel.categories.join(', ')}</span>
                    </>
                  )}
                  {channel.network && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{channel.network}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 font-mono-tabular text-slate-300">
                <Eye className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                {t.watchingCount(viewerCount)}
              </span>

              <span
                className={`inline-flex items-center gap-1.5 font-medium ${
                  channel.isAvailable ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    channel.isAvailable ? 'bg-emerald-400' : 'bg-red-500'
                  }`}
                  aria-hidden="true"
                />
                {channel.isAvailable ? t.available : t.unavailable}
              </span>
            </div>
          </div>

          {channel.streams.length > 0 && (
            <div className="pt-2 border-t border-slate-800/80 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-400 font-medium truncate">
                  {t.availableStreamsLabel(channel.streams.length)}
                </span>
                {activeStream && (
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={handleShareChannel}
                      aria-label={t.shareChannel}
                      data-testid="share-active-stream-btn"
                      className="flex items-center gap-1 text-slate-300 hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
                    >
                      {shareCopied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Share2 className="w-3.5 h-3.5" />
                      )}
                      <span>{shareCopied ? t.sharedCopied : t.shareChannel}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleProbeStream(
                          activeStream.url,
                          activeStream.referrer,
                          activeStream.userAgent
                        )
                      }
                      className="flex items-center gap-1 text-sky-400 hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Activity className="w-3.5 h-3.5" />
                      {t.testActiveStream}
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
                {channel.streams.map((stm, idx) => {
                  const isActive = idx === activeStreamIndex;
                  const health = streamHealthMap[stm.url] || 'unknown';
                  return (
                    <button
                      key={stm.id}
                      type="button"
                      onClick={() => onSelectStreamIndex(idx)}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left transition-colors ${
                        isActive
                          ? 'bg-sky-500/15 border-sky-500/60 text-slate-100'
                          : 'bg-[#0B0D12] border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-xs font-medium truncate">
                          <span className="font-mono-tabular text-sky-400">
                            #{formatUiNumber(idx + 1, uiLang)}
                          </span>
                          <span className="truncate">{stm.title || channel.name}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-400 truncate mt-0.5">
                          <span>{formatVideoQuality(stm.quality, uiLang)}</span>
                          {stm.feed && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{stm.feed}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-medium shrink-0 ${
                          health === 'live'
                            ? 'text-emerald-400'
                            : health === 'offline'
                              ? 'text-red-400'
                              : health === 'checking'
                                ? 'text-amber-400'
                                : 'text-slate-400'
                        }`}
                      >
                        {health === 'live'
                          ? t.live
                          : health === 'offline'
                            ? t.offline
                            : health === 'checking'
                              ? '...'
                              : t.noStreamBadge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
