import { useEffect, useState } from 'react';
import { Images, RotateCw } from 'lucide-react';
import { api } from '../api';
import { PhotoFrame } from '../components/PhotoFrame';
import { useServerEvents } from '../hooks/useServerEvents';
import type { AppSettings } from '../types';

export function FramePage() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [error, setError] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const root = document.documentElement;
    const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const previousTheme = theme?.content;
    root.classList.add('frame-route');
    theme?.setAttribute('content', '#111210');
    return () => {
      root.classList.remove('frame-route');
      if (theme && previousTheme) theme.setAttribute('content', previousTheme);
    };
  }, []);

  useEffect(() => {
    let active = true;
    void api.settings().then((next) => { if (active) setSettings(next); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : '无法连接服务'); });
    return () => { active = false; };
  }, [retryKey]);

  useServerEvents({
    settings: (data) => setSettings(data as AppSettings),
    library: () => setRefreshKey((value) => value + 1),
  });

  useEffect(() => {
    if (!settings?.display.dailyRefresh) return;
    const next = new Date();
    next.setHours(3, 30, 0, 0);
    if (next.getTime() <= Date.now()) next.setDate(next.getDate() + 1);
    const timer = setTimeout(() => window.location.reload(), next.getTime() - Date.now());
    return () => clearTimeout(timer);
  }, [settings?.display.dailyRefresh]);

  if (!settings) {
    return (
      <div className="frame-boot">
        {error ? <><strong>Frameo 暂时离线</strong><p>{error}</p><button type="button" onClick={() => { setError(''); setRetryKey((value) => value + 1); }}><RotateCw />重新连接</button></> : <><Images /><span>Frameo</span><small>让回忆，自然发生</small></>}
      </div>
    );
  }

  return <PhotoFrame settings={settings} variant="fullscreen" refreshKey={refreshKey} onOpenSettings={() => window.location.assign('/')} />;
}
