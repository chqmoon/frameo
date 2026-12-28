import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Github, LoaderCircle, RotateCcw, Save, ServerOff } from 'lucide-react';
import { api } from '../api';
import { GITHUB_URL } from '../constants';
import { Dashboard } from '../components/admin/Dashboard';
import { DisplayPage } from '../components/admin/DisplayPage';
import { HelpModal } from '../components/admin/HelpModal';
import { LibraryPage } from '../components/admin/LibraryPage';
import { PlaybackPage } from '../components/admin/PlaybackPage';
import { Sidebar, type AdminTab } from '../components/admin/Sidebar';
import { Toast } from '../components/ui';
import { useServerEvents } from '../hooks/useServerEvents';
import type { AppSettings, LibraryStatus } from '../types';

const pageMeta: Record<AdminTab, { eyebrow: string; title: string; description: string }> = {
  overview: { eyebrow: 'YOUR FRAME, AT A GLANCE', title: '概览', description: '预览画面，快速调整你的数码相框。' },
  library: { eyebrow: 'YOUR PHOTO LIBRARY', title: '照片库', description: '选择、整理与同步 NAS 中的珍贵回忆。' },
  playback: { eyebrow: 'SET THE RHYTHM', title: '播放设置', description: '从过渡动效到选片顺序，让播放更符合你的节奏。' },
  display: { eyebrow: 'MAKE IT YOURS', title: '显示与夜间', description: '调整画面比例、环境信息和长期运行方式。' },
};

export function AdminPage() {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [saved, setSaved] = useState<AppSettings | null>(null);
  const [status, setStatus] = useState<LibraryStatus | null>(null);
  const [initialError, setInitialError] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);
  const dirty = Boolean(settings && saved && JSON.stringify(settings) !== JSON.stringify(saved));
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  useEffect(() => {
    let active = true;
    setInitialError('');
    void Promise.all([api.settings(), api.status()]).then(([nextSettings, nextStatus]) => {
      if (!active) return;
      setSettings(nextSettings);
      setSaved(nextSettings);
      setStatus(nextStatus);
    }).catch((reason: unknown) => {
      if (active) setInitialError(reason instanceof Error ? reason.message : '无法连接 Frameo 服务');
    });
    return () => { active = false; };
  }, [retryKey]);

  useEffect(() => {
    const timer = setInterval(() => {
      void api.status().then(setStatus).catch(() => undefined);
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  useServerEvents({
    settings: (data) => {
      if (!dirtyRef.current) {
        const next = data as AppSettings;
        setSettings(next);
        setSaved(next);
      }
    },
    library: (data) => setStatus(data as LibraryStatus),
    scan: (data) => setStatus((current) => current ? { ...current, ...(data as Partial<LibraryStatus>) } : current),
  });

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => { if (dirty) event.preventDefault(); };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const save = useCallback(async (): Promise<boolean> => {
    if (!settings) return false;
    setSaving(true);
    try {
      const next = await api.saveSettings(settings);
      setSettings(next);
      setSaved(next);
      setToast({ message: '设置已保存，相框已同步更新', tone: 'success' });
      return true;
    } catch (reason) {
      setToast({ message: reason instanceof Error ? reason.message : '保存失败', tone: 'error' });
      return false;
    } finally {
      setSaving(false);
    }
  }, [settings]);

  if (!settings || !saved || !status) {
    return (
      <div className="admin-loading">
        {initialError ? <><ServerOff /><h1>暂时连不上 Frameo</h1><p>{initialError}</p><button className="button button-primary" type="button" onClick={() => setRetryKey((value) => value + 1)}>重新连接</button></> : <><div className="loading-brand"><ImagesMark /></div><LoaderCircle className="spin" /><p>正在唤醒你的相框…</p></>}
      </div>
    );
  }

  const meta = pageMeta[tab];
  return (
    <div className="admin-shell">
      <Sidebar active={tab} onChange={setTab} connected={!initialError} onHelp={() => setHelpOpen(true)} />
      <main className="admin-main">
        <header className="topbar">
          <div className="topbar-path"><span>Frameo</span><i>/</i><strong>{meta.title}</strong></div>
          <div className="topbar-actions">
            <span className="local-only" title="可通过私有组网或带身份认证的 HTTPS 反向代理远程访问"><i />私有部署 · 数据自持</span>
            {GITHUB_URL ? (
              <a className="button button-icon" href={GITHUB_URL} target="_blank" rel="noreferrer" title="GitHub 仓库" aria-label="GitHub 仓库"><Github /></a>
            ) : (
              <span className="button button-icon is-pending" title="GitHub 仓库地址将在上线后配置" aria-label="GitHub 仓库（待开放）"><Github /></span>
            )}
          </div>
        </header>
        <div className="admin-content">
          <div className="page-heading"><div><span className="eyebrow">{meta.eyebrow}</span><h1>{meta.title}</h1><p>{meta.description}</p></div>{dirty && <span className="unsaved-pill">有未保存的修改</span>}</div>
          {tab === 'overview' && <Dashboard settings={settings} onChange={setSettings} status={status} onTab={setTab} />}
          {tab === 'library' && <LibraryPage settings={settings} onChange={setSettings} status={status} onSave={save} onStatus={setStatus} />}
          {tab === 'playback' && <PlaybackPage settings={settings} onChange={setSettings} />}
          {tab === 'display' && <DisplayPage settings={settings} onChange={setSettings} />}
        </div>
      </main>
      {dirty && (
        <div className="save-bar">
          <div><span className="save-indicator" /><strong>修改尚未保存</strong><small>预览已更新，保存后同步到所有相框。</small></div>
          <button type="button" className="button button-ghost" disabled={saving} onClick={() => setSettings(saved)}><RotateCcw />放弃修改</button>
          <button type="button" className="button button-primary" disabled={saving} onClick={() => void save()}>{saving ? <LoaderCircle className="spin" /> : <Save />}{saving ? '正在保存' : '保存设置'}</button>
        </div>
      )}
      {toast && <Toast message={toast.message} tone={toast.tone} onClose={() => setToast(null)} />}
      {helpOpen && <HelpModal frameUrl={`${window.location.origin}/frame`} onClose={() => setHelpOpen(false)} />}
      {!dirty && toast?.tone === 'success' && <span className="sr-only"><Check />已保存</span>}
    </div>
  );
}

function ImagesMark() {
  return <svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><rect x="5" y="5" width="38" height="38" rx="12" fill="currentColor" /><path d="M13 32L20 23L25 28L30 21L36 32H13Z" fill="white" /><circle cx="30.5" cy="16.5" r="3.5" fill="white" /></svg>;
}
