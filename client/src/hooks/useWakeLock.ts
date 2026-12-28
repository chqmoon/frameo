import NoSleep from '@zakj/no-sleep';
import { useCallback, useEffect, useRef, useState } from 'react';

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

interface NoSleepLike {
  enabled: boolean;
  noSleepVideo?: HTMLVideoElement;
  disable: () => void;
}

export type WakeLockMode = 'disabled' | 'pending' | 'native' | 'video' | 'unavailable';

export interface WakeLockStatus {
  mode: WakeLockMode;
  detail: string;
  retry: () => void;
}

const modeDetails: Record<WakeLockMode, string> = {
  disabled: '保持屏幕唤醒已关闭。',
  pending: '正在尝试保持屏幕常亮…',
  native: '系统 Wake Lock 已生效。',
  video: '静音视频回退正在产生播放进度；这不代表系统 Wake Lock 已生效，也不能保证阻止系统熄屏。',
  unavailable: '常亮未生效。轻点画面可重试；若仍自动熄屏，请检查浏览器诊断信息，或调整设备的自动锁定时间。',
};

function missingNativeWakeLockDetail(): string {
  if (!window.isSecureContext) {
    return '浏览器未把当前播放页视为安全上下文（isSecureContext=false）。请确认播放页本身使用受信任的 HTTPS、没有证书警告；主屏幕图标也必须从这个 HTTPS 页面重新添加。';
  }
  return '当前播放页已是安全上下文，但浏览器未提供系统 Wake Lock（navigator.wakeLock）。iPad 需 iPadOS 18.4 或更高版本；其他设备需使用支持该 API 的新版浏览器。';
}

export function useWakeLock(enabled: boolean): WakeLockStatus {
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);
  const retryRef = useRef<() => void>(() => undefined);
  const [status, setStatus] = useState<Omit<WakeLockStatus, 'retry'>>({
    mode: 'disabled',
    detail: modeDetails.disabled,
  });
  const retry = useCallback(() => retryRef.current(), []);

  useEffect(() => {
    if (!enabled) {
      setStatus({ mode: 'disabled', detail: modeDetails.disabled });
      retryRef.current = () => undefined;
      return;
    }

    let active = true;
    let nativeRequesting = false;
    let videoRequesting = false;
    let playAttempt = 0;
    let lastProgressAt = Date.now();
    let fallbackReason = '';
    let fallback: NoSleepLike | null = null;
    let retryTimer: number | null = null;
    let watchdogTimer: number | null = null;
    let removeVideoListeners: (() => void) | null = null;
    const root = document.documentElement;

    const update = (mode: WakeLockMode, detail = modeDetails[mode]) => {
      if (!active) return;
      root.dataset.frameoWakeLock = mode;
      setStatus((current) => current.mode === mode && current.detail === detail ? current : { mode, detail });
    };

    const scheduleRetry = () => {
      if (!active || retryTimer !== null) return;
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        void request();
      }, 4000);
    };

    const failVideo = (detail = modeDetails.unavailable) => {
      if (!active) return;
      if (fallback) fallback.enabled = false;
      update('unavailable', detail);
    };

    const ensureFallback = (): NoSleepLike | null => {
      if (fallback) return fallback;
      const instance = new NoSleep() as NoSleepLike;
      const video = instance.noSleepVideo;
      if (!video) return null;
      fallback = instance;

      video.autoplay = true;
      video.preload = 'auto';
      video.muted = true;
      video.defaultMuted = true;
      video.loop = true;
      video.playsInline = true;
      video.controls = false;
      video.disablePictureInPicture = true;
      video.setAttribute('muted', '');
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.setAttribute('x5-video-player-type', 'h5');
      video.setAttribute('x5-video-player-fullscreen', 'false');
      video.setAttribute('aria-hidden', 'true');
      video.dataset.frameoWakeLock = 'fallback';
      Object.assign(video.style, {
        position: 'fixed', left: '0', bottom: '0', width: '2px', height: '2px',
        opacity: '0.02', pointerEvents: 'none', zIndex: '0',
      });

      const onPlay = () => {
        if (!active || root.dataset.frameoWakeLock === 'video') return;
        update('pending', '常亮回退已启动，正在确认视频播放进度…');
      };
      const onTimeUpdate = () => {
        if (!active || video.paused || document.visibilityState !== 'visible') return;
        lastProgressAt = Date.now();
        instance.enabled = true;
        update('video', fallbackReason
          ? `${fallbackReason} 当前仅静音视频正在播放，不能保证设备常亮。`
          : modeDetails.video);
      };
      const onPause = () => {
        if (!active || document.visibilityState !== 'visible') return;
        failVideo('常亮回退视频已暂停。轻点画面重试；若仍熄屏，请使用受信任的 HTTPS 或调整自动锁定时间。');
        scheduleRetry();
      };
      const onFailure = () => {
        if (!active) return;
        failVideo('常亮回退视频加载或播放失败。轻点画面重试；HTTP 浏览器可能仍会按系统设置熄屏。');
        scheduleRetry();
      };
      video.addEventListener('play', onPlay);
      video.addEventListener('playing', onPlay);
      video.addEventListener('timeupdate', onTimeUpdate);
      video.addEventListener('pause', onPause);
      video.addEventListener('stalled', onFailure);
      video.addEventListener('error', onFailure);
      removeVideoListeners = () => {
        video.removeEventListener('play', onPlay);
        video.removeEventListener('playing', onPlay);
        video.removeEventListener('timeupdate', onTimeUpdate);
        video.removeEventListener('pause', onPause);
        video.removeEventListener('stalled', onFailure);
        video.removeEventListener('error', onFailure);
      };
      return instance;
    };

    const playFallback = (fromUserGesture = false): void => {
      if (!active || document.visibilityState !== 'visible') return;
      if (sentinelRef.current && !sentinelRef.current.released) return;
      const currentVideo = fallback?.noSleepVideo;
      if (currentVideo && !currentVideo.paused && !currentVideo.ended && root.dataset.frameoWakeLock === 'video') return;
      if (videoRequesting && !fromUserGesture) return;
      const instance = ensureFallback();
      const video = instance?.noSleepVideo;
      if (!instance || !video) {
        failVideo('当前浏览器无法创建常亮回退视频。请使用受信任的 HTTPS 以启用系统 Wake Lock。');
        return;
      }

      const attempt = ++playAttempt;
      videoRequesting = true;
      update('pending', fromUserGesture ? '正在通过本次轻点恢复常亮回退…' : modeDetails.pending);
      let playResult: Promise<void>;
      try {
        // Deliberately call play() synchronously in the gesture handler's call stack.
        playResult = Promise.resolve(video.play());
      } catch (error) {
        videoRequesting = false;
        const name = error instanceof Error ? error.name : '';
        failVideo(name === 'NotAllowedError'
          ? '浏览器拒绝了本次静音视频播放。请再轻点一次；页面没有额外的“允许静音视频”授权选项。'
          : modeDetails.unavailable);
        scheduleRetry();
        return;
      }

      void playResult.then(() => {
        if (attempt !== playAttempt) return;
        if (!active) {
          video.pause();
          return;
        }
        instance.enabled = true;
        lastProgressAt = Date.now();
        if (video.paused) failVideo('浏览器接受了播放请求，但回退视频仍处于暂停状态。请轻点重试。');
        else update('pending', '回退视频已启动，正在确认持续播放进度…');
      }).catch((error: unknown) => {
        if (attempt !== playAttempt || !active) return;
        const name = error instanceof Error ? error.name : '';
        failVideo(name === 'NotAllowedError'
          ? '浏览器阻止了静音视频自动播放。请轻点画面重试；不需要寻找不存在的授权弹窗。'
          : '常亮回退播放失败。轻点画面重试；若仍自动熄屏，请使用受信任的 HTTPS 或调整自动锁定时间。');
        scheduleRetry();
      }).finally(() => {
        if (attempt === playAttempt) videoRequesting = false;
      });
    };

    const request = async (): Promise<void> => {
      if (!active || document.visibilityState !== 'visible') return;
      if (sentinelRef.current && !sentinelRef.current.released) return;
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
      };

      if (!nav.wakeLock) {
        fallbackReason = missingNativeWakeLockDetail();
        root.dataset.frameoWakeLockSecure = String(window.isSecureContext);
        root.dataset.frameoWakeLockApi = 'missing';
        playFallback();
        return;
      }
      root.dataset.frameoWakeLockSecure = String(window.isSecureContext);
      root.dataset.frameoWakeLockApi = 'available';
      if (nativeRequesting) return;
      nativeRequesting = true;
      update('pending');
      try {
        const sentinel = await nav.wakeLock.request('screen');
        if (!active) {
          await sentinel.release();
          return;
        }
        sentinelRef.current = sentinel;
        update('native');
        const onRelease = () => {
          sentinel.removeEventListener('release', onRelease);
          if (sentinelRef.current === sentinel) sentinelRef.current = null;
          if (!active) return;
          update('pending', '系统 Wake Lock 已释放，正在重新请求…');
          scheduleRetry();
        };
        sentinel.addEventListener('release', onRelease);
      } catch (error) {
        const name = error instanceof Error && error.name ? `（${error.name}）` : '';
        update('unavailable', `系统 Wake Lock 请求失败${name}。请保持页面在前台后轻点重试，并检查设备低电量模式与自动锁定设置。`);
      } finally {
        nativeRequesting = false;
      }
    };

    const onUserGesture = () => {
      if (!active || document.visibilityState !== 'visible') return;
      const nav = navigator as Navigator & { wakeLock?: unknown };
      if (!nav.wakeLock) playFallback(true);
      else void request();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void request();
    };
    const retryFromLifecycle = () => void request();
    retryRef.current = onUserGesture;

    update('pending');
    void request();
    watchdogTimer = window.setInterval(() => {
      if (!active || document.visibilityState !== 'visible') return;
      const video = fallback?.noSleepVideo;
      if (!video || (sentinelRef.current && !sentinelRef.current.released)) return;
      if (video.paused || video.ended) {
        failVideo('常亮回退视频当前没有播放。轻点画面重试；若仍熄屏，请使用受信任的 HTTPS 或调整自动锁定时间。');
        scheduleRetry();
      } else if (Date.now() - lastProgressAt > 9000) {
        failVideo('回退视频超过 9 秒没有播放进度，不能视为常亮成功。轻点画面可重新启动。');
        video.pause();
        scheduleRetry();
      }
    }, 3000);

    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('fullscreenchange', retryFromLifecycle);
    document.addEventListener('pointerdown', onUserGesture, { passive: true, capture: true });
    document.addEventListener('touchend', onUserGesture, { passive: true, capture: true });
    document.addEventListener('click', onUserGesture, { capture: true });
    window.addEventListener('pageshow', retryFromLifecycle);
    window.addEventListener('focus', retryFromLifecycle);

    return () => {
      active = false;
      retryRef.current = () => undefined;
      if (retryTimer !== null) clearTimeout(retryTimer);
      if (watchdogTimer !== null) clearInterval(watchdogTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('fullscreenchange', retryFromLifecycle);
      document.removeEventListener('pointerdown', onUserGesture, true);
      document.removeEventListener('touchend', onUserGesture, true);
      document.removeEventListener('click', onUserGesture, true);
      window.removeEventListener('pageshow', retryFromLifecycle);
      window.removeEventListener('focus', retryFromLifecycle);
      if (sentinelRef.current && !sentinelRef.current.released) void sentinelRef.current.release();
      sentinelRef.current = null;
      removeVideoListeners?.();
      fallback?.disable();
      fallback?.noSleepVideo?.remove();
      delete root.dataset.frameoWakeLock;
      delete root.dataset.frameoWakeLockSecure;
      delete root.dataset.frameoWakeLockApi;
    };
  }, [enabled]);

  return { ...status, retry };
}
