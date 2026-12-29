import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Aperture, ChevronLeft, ChevronRight, CircleAlert, Clock3, Images, MapPin, Maximize2, Minimize2,
  Pause, Play, RotateCw, Settings2, SunMedium,
} from 'lucide-react';
import { api, displayUrl } from '../api';
import { CalendarWidget, WeatherWidget, lunarDateText } from './AmbientWidgets';
import { useClock } from '../hooks/useClock';
import { useWakeLock } from '../hooks/useWakeLock';
import type { AppSettings, LivePhotoMode, Photo, Transition } from '../types';
import { formatPhotoDate, isNightMode } from '../utils';

interface PhotoFrameProps {
  settings: AppSettings;
  variant?: 'preview' | 'fullscreen';
  onOpenSettings?: () => void;
  refreshKey?: number;
}

interface PhotoLayerProps {
  photo: Photo;
  settings: AppSettings;
  active: boolean;
  loaded: boolean;
  transition: Transition;
  direction: number;
  motionIndex: number;
  viewport: { width: number; height: number };
  livePhotoMode: LivePhotoMode;
  nightActive: boolean;
  onLoad: () => void;
  onError: () => void;
}

type FrameDisplayMode = 'browser' | 'standalone' | 'fullscreen';

function readDisplayMode(): FrameDisplayMode {
  if (window.matchMedia('(display-mode: fullscreen)').matches) return 'fullscreen';
  const nav = navigator as Navigator & { standalone?: boolean };
  if (window.matchMedia('(display-mode: standalone)').matches || nav.standalone) return 'standalone';
  return 'browser';
}

const motionPresets = [
  [{ transform: 'scale(1.03) translate3d(-1.5%, -1%, 0)' }, { transform: 'scale(1.13) translate3d(1.5%, 1%, 0)' }],
  [{ transform: 'scale(1.12) translate3d(1.5%, -1%, 0)' }, { transform: 'scale(1.03) translate3d(-1.5%, 1%, 0)' }],
  [{ transform: 'scale(1.04) translate3d(0, 1.5%, 0)' }, { transform: 'scale(1.14) translate3d(0, -1.5%, 0)' }],
  [{ transform: 'scale(1.14) translate3d(-1%, 1%, 0)' }, { transform: 'scale(1.04) translate3d(1%, -1%, 0)' }],
];

function PhotoLayer({
  photo, settings, active, loaded, transition, direction, motionIndex, viewport,
  livePhotoMode, nightActive, onLoad, onError,
}: PhotoLayerProps) {
  const imageRef = useRef<HTMLImageElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [motionVisible, setMotionVisible] = useState(false);
  const [motionFailed, setMotionFailed] = useState(false);
  const url = useMemo(() => displayUrl(photo, viewport), [photo, viewport]);
  const fit = settings.playback.fit;
  const showMotion = active && photo.hasMotion && livePhotoMode !== 'static' && !nightActive && !motionFailed;
  const motionUrl = showMotion ? `/api/photos/${photo.id}/motion?mode=${livePhotoMode}` : '';

  useEffect(() => {
    if (!active || !isLoaded || showMotion || !settings.playback.motion || fit === 'tile') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const image = imageRef.current;
    if (!image?.animate) return;
    const frames = motionPresets[motionIndex % motionPresets.length] ?? motionPresets[0]!;
    const animation = image.animate(frames, {
      duration: settings.playback.intervalSeconds * 1000 + settings.playback.transitionMs,
      easing: 'linear',
      fill: 'forwards',
    });
    return () => animation.cancel();
  }, [active, fit, isLoaded, motionIndex, photo.id, settings.playback.intervalSeconds, settings.playback.motion, settings.playback.transitionMs, showMotion]);

  useEffect(() => {
    setMotionVisible(false);
    if (!showMotion) return;
    const video = videoRef.current;
    if (!video) return;
    let cancelled = false;
    video.muted = livePhotoMode === 'silent';
    const start = () => {
      void video.play().then(() => {
        if (!cancelled) setMotionVisible(true);
      }).catch(() => {
        if (cancelled) return;
        if (livePhotoMode !== 'full') { setMotionFailed(true); return; }
        video.muted = true;
        void video.play().then(() => {
          if (!cancelled) setMotionVisible(true);
        }).catch(() => setMotionFailed(true));
      });
    };
    start();
    return () => {
      cancelled = true;
      video.pause();
    };
  }, [showMotion, livePhotoMode, motionUrl]);

  const handleLoad = () => {
    setIsLoaded(true);
    if (active) onLoad();
  };

  return (
    <div
      className={`photo-layer ${active ? 'current' : 'previous'} transition-${transition} ${isLoaded ? 'is-loaded' : ''}`}
      data-direction={direction > 0 ? 'forward' : 'backward'}
      style={{ '--transition-ms': `${settings.playback.transitionMs}ms` } as React.CSSProperties}
      aria-hidden={!active}
    >
      {fit === 'blur' && <img className="photo-backdrop" src={url} alt="" aria-hidden="true" />}
      {fit === 'tile' ? (
        <>
          <div className="photo-tile" style={{ backgroundImage: `url(${url})` }} />
          <img ref={imageRef} className="photo-probe" src={url} alt="" onLoad={handleLoad} onError={active ? onError : undefined} />
        </>
      ) : (
        <img
          ref={imageRef}
          className={`photo-image fit-${fit}`}
          src={url}
          alt={active ? photo.filename : ''}
          draggable={false}
          onLoad={handleLoad}
          onError={active ? onError : undefined}
        />
      )}
      {showMotion && (
        <video
          ref={videoRef}
          className={`motion-video fit-${fit} ${motionVisible ? 'visible' : ''}`}
          src={motionUrl}
          muted={livePhotoMode === 'silent'}
          playsInline
          preload="auto"
          onEnded={() => setMotionVisible(false)}
          onError={() => setMotionFailed(true)}
        />
      )}
    </div>
  );
}

export function PhotoFrame({ settings, variant = 'preview', onOpenSettings, refreshKey = 0 }: PhotoFrameProps) {
  const [items, setItems] = useState<Photo[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [previous, setPrevious] = useState<Photo | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [slideKey, setSlideKey] = useState(0);
  const [direction, setDirection] = useState(1);
  const [playing, setPlaying] = useState(true);
  const [controlsVisible, setControlsVisible] = useState(variant === 'preview');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [displayMode, setDisplayMode] = useState<FrameDisplayMode>(readDisplayMode);
  const [notice, setNotice] = useState('');
  const [previewScale, setPreviewScale] = useState(1);
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });
  const containerRef = useRef<HTMLDivElement>(null);
  const controlsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  const currentIdRef = useRef<string | null>(null);
  const wakeFailureShown = useRef(false);
  const wakeRetryNotice = useRef(false);
  const now = useClock();
  const nightActive = isNightMode(settings.night, now);
  const current = items[currentIndex] ?? null;
  currentIdRef.current = current?.id ?? null;
  const playlistSignature = JSON.stringify([settings.sources, settings.filters, settings.playback.order]);

  const wakeLock = useWakeLock(variant === 'fullscreen' && settings.display.keepAwake);

  useLayoutEffect(() => {
    if (variant !== 'preview') return;
    const element = containerRef.current;
    if (!element) return;
    const update = () => {
      const width = element.clientWidth;
      if (width > 0) setPreviewScale(width / 1280);
    };
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [variant, loading, current?.id]);

  useEffect(() => {
    let timer: number | null = null;
    const update = () => {
      if (timer !== null) clearTimeout(timer);
      timer = window.setTimeout(() => {
        const next = { width: window.innerWidth, height: window.innerHeight };
        setViewport((current) => current.width === next.width && current.height === next.height ? current : next);
      }, 180);
    };
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      if (timer !== null) clearTimeout(timer);
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  useEffect(() => {
    const queries = ['fullscreen', 'standalone'].map((mode) => window.matchMedia(`(display-mode: ${mode})`));
    const update = () => setDisplayMode(readDisplayMode());
    queries.forEach((query) => query.addEventListener('change', update));
    window.addEventListener('pageshow', update);
    update();
    return () => {
      queries.forEach((query) => query.removeEventListener('change', update));
      window.removeEventListener('pageshow', update);
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void api.playlist().then((result) => {
      if (!active) return;
      const activeId = currentIdRef.current;
      const preserved = activeId ? result.items.findIndex((item) => item.id === activeId) : -1;
      setItems(result.items);
      setCurrentIndex(preserved >= 0 ? preserved : 0);
      setPrevious(null);
      // A library refresh keeps the same mounted image when its id is unchanged.
      // Resetting loaded here would silence the playback timer without another load event.
      if (!activeId || preserved < 0) setLoaded(false);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : '无法读取播放列表');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [playlistSignature, refreshKey, reloadToken]);

  const goTo = useCallback((step: number) => {
    if (items.length < 2) return;
    const nextIndex = (currentIndex + step + items.length) % items.length;
    setPrevious(items[currentIndex] ?? null);
    setCurrentIndex(nextIndex);
    setDirection(step > 0 ? 1 : -1);
    setSlideKey((value) => value + 1);
    setLoaded(false);
    setLoadError('');
  }, [currentIndex, items]);

  useEffect(() => {
    if (!previous) return;
    const timer = setTimeout(() => setPrevious(null), settings.playback.transitionMs + 100);
    return () => clearTimeout(timer);
  }, [previous, settings.playback.transitionMs, slideKey]);

  useEffect(() => {
    if (!playing || !loaded || nightActive || items.length < 2 || loadError) return;
    const timer = setTimeout(() => goTo(1), settings.playback.intervalSeconds * 1000);
    return () => clearTimeout(timer);
  }, [current?.id, goTo, items.length, loadError, loaded, nightActive, playing, settings.playback.intervalSeconds]);

  useEffect(() => {
    if (!current || loaded || nightActive || !playing) return;
    const timer = setTimeout(() => {
      setLoadError(`「${current.filename}」加载超时，即将跳过`);
    }, 20_000);
    return () => clearTimeout(timer);
  }, [current?.id, loaded, nightActive, playing, slideKey]);

  useEffect(() => {
    if (!loadError || items.length < 2) return;
    const timer = setTimeout(() => goTo(1), 1600);
    return () => clearTimeout(timer);
  }, [goTo, items.length, loadError]);

  useEffect(() => {
    if (!current || items.length < 2) return;
    const preload = [1, 2].map((offset) => items[(currentIndex + offset) % items.length]).filter((item): item is Photo => Boolean(item));
    const images = preload.map((photo) => {
      const image = new Image();
      image.src = displayUrl(photo, viewport);
      void image.decode().catch(() => undefined);
      return image;
    });
    return () => images.forEach((image) => { image.onload = null; image.onerror = null; });
  }, [current, currentIndex, items, viewport]);

  const resolvedTransition: Exclude<Transition, 'random'> = settings.playback.transition === 'random'
    ? (['kenburns', 'fade', 'slide', 'depth', 'reveal', 'iris'][slideKey % 6] as Exclude<Transition, 'random'>)
    : settings.playback.transition;

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (controlsTimer.current) clearTimeout(controlsTimer.current);
    if (variant === 'fullscreen') {
      controlsTimer.current = setTimeout(() => setControlsVisible(false), 3500);
    }
  }, [variant]);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(''), 5000);
  }, []);

  const retryWakeLock = useCallback(() => {
    if (wakeLock.mode === 'native' || wakeLock.mode === 'video') {
      showNotice(wakeLock.detail);
      return;
    }
    wakeRetryNotice.current = true;
    wakeLock.retry();
    showNotice('正在重新检查屏幕常亮能力…');
  }, [showNotice, wakeLock.detail, wakeLock.mode, wakeLock.retry]);

  const toggleFullscreen = useCallback(async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => void | Promise<void>;
    };
    try {
      if (document.fullscreenElement || doc.webkitFullscreenElement) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
        return;
      }
      if (displayMode === 'fullscreen') {
        showNotice('主屏幕全屏模式已启用，无需再次进入全屏。');
        return;
      }
      if (displayMode === 'standalone') {
        showNotice('当前从主屏幕图标运行，系统状态栏与全屏显示由 iPadOS 控制，网页无法强制隐藏；此模式没有可退出的网页全屏。');
        return;
      }

      const element = containerRef.current as (HTMLDivElement & { webkitRequestFullscreen?: () => void | Promise<void> }) | null;
      if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
      else if (element?.webkitRequestFullscreen) await element.webkitRequestFullscreen();
      else showNotice('当前浏览器未提供网页全屏。iPad 请在 Safari 中点“分享 → 添加到主屏幕”，再从新图标打开。');
    } catch {
      showNotice(displayMode === 'standalone'
        ? '当前主屏幕应用未提供网页全屏入口，由 iPadOS 管理；无需重新添加图标。'
        : '浏览器未允许网页全屏。iPad 可使用 Safari“添加到主屏幕”，再从新图标打开。');
    }
  }, [displayMode, showNotice]);

  useEffect(() => {
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    const onFullscreen = () => setIsFullscreen(Boolean(document.fullscreenElement || doc.webkitFullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreen);
    document.addEventListener('webkitfullscreenchange', onFullscreen);
    onFullscreen();
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreen);
      document.removeEventListener('webkitfullscreenchange', onFullscreen);
    };
  }, []);

  useEffect(() => {
    if (variant !== 'fullscreen' || !settings.display.keepAwake) return;
    if (wakeRetryNotice.current && wakeLock.mode !== 'pending') {
      showNotice(wakeLock.detail);
      wakeRetryNotice.current = false;
      wakeFailureShown.current = wakeLock.mode === 'unavailable';
      return;
    }
    if (wakeLock.mode === 'unavailable' && !wakeFailureShown.current) {
      showNotice(wakeLock.detail);
      wakeFailureShown.current = true;
    }
    if (wakeLock.mode === 'native' || wakeLock.mode === 'video' || wakeLock.mode === 'disabled') {
      wakeFailureShown.current = false;
    }
  }, [settings.display.keepAwake, showNotice, variant, wakeLock.detail, wakeLock.mode]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') goTo(1);
      if (event.key === 'ArrowLeft') goTo(-1);
      if (event.key === ' ') { event.preventDefault(); setPlaying((value) => !value); }
      if (event.key.toLowerCase() === 'f') void toggleFullscreen();
      revealControls();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goTo, revealControls, toggleFullscreen]);

  useEffect(() => () => {
    if (controlsTimer.current) clearTimeout(controlsTimer.current);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
  }, []);

  const timeText = new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit', minute: '2-digit', hour12: !settings.overlay.use24Hour,
  }).format(now);
  const dateText = new Intl.DateTimeFormat('zh-CN', {
    month: 'long', day: 'numeric', weekday: 'long',
  }).format(now);

  const onPointerDown = (event: React.PointerEvent) => {
    pointerStart.current = { x: event.clientX, y: event.clientY };
    revealControls();
  };
  const onPointerUp = (event: React.PointerEvent) => {
    const start = pointerStart.current;
    pointerStart.current = null;
    if (!start || Math.abs(event.clientY - start.y) > 50) return;
    const distance = event.clientX - start.x;
    if (Math.abs(distance) > 60) goTo(distance < 0 ? 1 : -1);
  };

  const controls = (
    <div className={`frame-controls ${controlsVisible ? 'visible' : ''}`} onPointerDown={(event) => event.stopPropagation()}>
      <button type="button" onClick={() => goTo(-1)} aria-label="上一张" disabled={items.length < 2}><ChevronLeft /></button>
      <button type="button" className="control-primary" onClick={() => setPlaying((value) => !value)} aria-label={playing ? '暂停' : '播放'}>
        {playing ? <Pause /> : <Play />}
      </button>
      <button type="button" onClick={() => goTo(1)} aria-label="下一张" disabled={items.length < 2}><ChevronRight /></button>
      <span className="control-divider" />
      <button
        type="button"
        onClick={() => void toggleFullscreen()}
        aria-label={isFullscreen ? '退出全屏' : displayMode === 'fullscreen' ? '主屏幕全屏已启用' : '全屏'}
        title={displayMode === 'fullscreen' && !isFullscreen ? '主屏幕全屏已启用' : undefined}
      >
        {isFullscreen ? <Minimize2 /> : <Maximize2 />}
      </button>
      {variant === 'fullscreen' && settings.display.keepAwake && (
        <button
          type="button"
          className="wake-lock-control"
          data-mode={wakeLock.mode}
          onClick={retryWakeLock}
          aria-label={`屏幕常亮状态：${wakeLock.detail}`}
          title={wakeLock.detail}
        >
          {wakeLock.mode === 'pending' ? <RotateCw className="spin" /> : wakeLock.mode === 'unavailable' ? <CircleAlert /> : <SunMedium />}
        </button>
      )}
      {onOpenSettings && <button type="button" onClick={onOpenSettings} aria-label="打开设置"><Settings2 /></button>}
    </div>
  );

  if (loading && items.length === 0) {
    return <div className={`photo-frame frame-${variant} frame-empty`}><div className="empty-orbit"><Images /></div><p>正在整理你的回忆…</p></div>;
  }

  if (error && items.length === 0) {
    return (
      <div className={`photo-frame frame-${variant} frame-empty`}>
        <Images /><strong>暂时无法连接照片库</strong><p>{error}</p>
        <button className="frame-empty-button" type="button" onClick={() => setReloadToken((value) => value + 1)}><RotateCw />重新连接</button>
      </div>
    );
  }

  if (!current) {
    return (
      <div className={`photo-frame frame-${variant} frame-empty`}>
        <div className="empty-orbit"><Images /></div><strong>相框已就绪，只差照片</strong>
        <p>{settings.filters.favoritesOnly ? '收藏夹还是空的，可放宽筛选或先收藏照片。' : '选择 NAS 中的相册文件夹，扫描后就会出现在这里。'}</p>
        {onOpenSettings && <button className="frame-empty-button" type="button" onClick={onOpenSettings}>选择照片文件夹</button>}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`photo-frame frame-${variant} ${controlsVisible ? 'show-controls' : ''}`}
      style={variant === 'preview' ? { '--preview-scale': previewScale } as React.CSSProperties : undefined}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerMove={variant === 'fullscreen' ? revealControls : undefined}
      role="region"
      aria-label="数码相框"
    >
      <div className="frame-stage">
      {nightActive ? (
        <div className={`night-screen night-mode-${settings.night.mode}`}>
          {settings.night.mode === 'clock' && (
            <div className="night-clock" style={{ opacity: settings.night.brightness / 100 }}>
              <Clock3 />
              <div className="night-time">{timeText}</div>
              <div className="night-date">{dateText}</div>
              {settings.overlay.lunar && <div className="night-lunar">{lunarDateText(now)}</div>}
              <div className="night-hint">夜间模式 · {settings.night.end} 继续播放</div>
            </div>
          )}
        </div>
      ) : (
        <>
          {previous && (
            <PhotoLayer
              key={`previous-${previous.id}-${slideKey}`}
              photo={previous} settings={settings} active={false} loaded
              transition={resolvedTransition} direction={direction} motionIndex={slideKey - 1} viewport={viewport}
              livePhotoMode={settings.playback.livePhotoMode} nightActive={nightActive}
              onLoad={() => undefined} onError={() => undefined}
            />
          )}
          <PhotoLayer
            key={`${current.id}-${slideKey}`}
            photo={current} settings={settings} active loaded={loaded}
            transition={resolvedTransition} direction={direction} motionIndex={slideKey} viewport={viewport}
            livePhotoMode={settings.playback.livePhotoMode} nightActive={nightActive}
            onLoad={() => setLoaded(true)}
            onError={() => setLoadError(`无法加载「${current.filename}」，即将跳过`)}
          />
          <div className="frame-vignette" />
          {current.hasMotion && settings.playback.livePhotoMode !== 'static' && !nightActive && (
            <div className="motion-badge" aria-label="动态照片"><Aperture /><span>动态照片</span></div>
          )}
          <WeatherWidget settings={settings} />
          {settings.overlay.photoInfo && (
            <div className="frame-photo-info">
              <time>{formatPhotoDate(current.takenAt)}</time>
              <span>{current.filename}</span>
              {(current.camera || (settings.overlay.location && current.latitude !== null)) && (
                <small>
                  {current.camera && <>{current.camera}</>}
                  {current.camera && settings.overlay.location && current.latitude !== null && <i>·</i>}
                  {settings.overlay.location && current.latitude !== null && current.longitude !== null && (
                    <><MapPin />{current.latitude.toFixed(3)}, {current.longitude.toFixed(3)}</>
                  )}
                </small>
              )}
            </div>
          )}
          <CalendarWidget settings={settings} now={now} timeText={timeText} />
          {variant === 'preview' && <div className="preview-badge"><span />实时预览</div>}
          {loadError && <div className="frame-notice">{loadError}</div>}
        </>
      )}
      {variant === 'fullscreen' && settings.display.keepAwake && wakeLock.mode === 'unavailable' && (
        <button
          type="button"
          className="wake-alert"
          onClick={retryWakeLock}
          aria-label={wakeLock.detail}
        >
          <CircleAlert /><span>常亮未生效 · 轻点重试</span>
        </button>
      )}
      {notice && <div className="frame-notice notice-global">{notice}</div>}
      {controls}
      </div>
    </div>
  );
}
