import { useEffect, useState } from 'react';
import { Check, CheckCircle2, FolderCheck, FolderOpen, LoaderCircle, ScanLine, ShieldCheck, X } from 'lucide-react';
import { api } from '../../api';
import type { AppSettings, LibraryStatus, SystemStatus } from '../../types';
import { sourceName } from '../../utils';
import { SettingRow, Toggle } from '../ui';
import { DirectoryPicker } from './DirectoryPicker';
import { PhotoGrid } from './PhotoGrid';

function formatCacheSize(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  return `${Math.max(0, Math.round(bytes / 1024 ** 2))} MB`;
}

export function LibraryPage({ settings, onChange, status, onSave, onStatus }: {
  settings: AppSettings;
  onChange: (settings: AppSettings) => void;
  status: LibraryStatus;
  onSave: () => Promise<boolean>;
  onStatus: (status: LibraryStatus) => void;
}) {
  const [scanning, setScanning] = useState(false);
  const [actionMessage, setActionMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [system, setSystem] = useState<SystemStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.systemStatus().then((value) => { if (!cancelled) setSystem(value); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [status.lastScanAt]);

  const updateSources = (sources: string[]) => {
    setActionMessage('');
    setActionError('');
    onChange({ ...settings, sources });
  };

  const scan = async () => {
    setScanning(true);
    setActionError('');
    setActionMessage('');
    try {
      if (!(await onSave())) {
        setActionError('设置尚未保存，扫描没有开始。请根据页面提示检查后重试。');
        return;
      }
      const result = await api.scan();
      onStatus(result.status);
      setActionMessage('来源已保存，扫描已在后台开始。可以继续调整其它设置。');
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : '无法开始扫描');
    } finally {
      setScanning(false);
    }
  };

  const refreshStatus = async () => {
    try { onStatus(await api.status()); } catch { /* SSE will provide the next update. */ }
  };

  return (
    <div className="library-page">
      <section className="source-panel panel">
        <div className="panel-heading">
          <div><span className="eyebrow">PHOTO SOURCES</span><h2>选择照片来源</h2></div>
          <span className="source-count-badge"><FolderOpen />{settings.sources.length} 个来源</span>
        </div>
        <p className="panel-description">在左侧浏览并勾选文件夹，在右侧确认来源；最后统一保存并扫描，不需要逐层重复添加。</p>

        <div className="source-manager">
          <div className="source-browser-pane">
            <div className="source-pane-heading"><span>1</span><div><strong>浏览共享空间</strong><small>点文件夹名称进入，点左侧方框勾选</small></div></div>
            <DirectoryPicker sources={settings.sources} onChange={updateSources} />
          </div>

          <aside className="source-selection-pane">
            <div className="source-pane-heading"><span>2</span><div><strong>确认已选照片库</strong><small>每个来源都会包含全部子文件夹</small></div></div>

            <div className="source-selection-card">
            <div className={`source-selection-list ${settings.sources.length ? 'has-sources' : ''}`}>
              {settings.sources.length === 0 ? (
                <div className="source-selection-empty">
                  <FolderCheck />
                  <strong>还没有选择照片库</strong>
                  <p>从左侧勾选一个或多个文件夹，它们会出现在这里。</p>
                </div>
              ) : (
                <>
                  {settings.sources.map((source) => (
                    <div className="selected-source-card" key={source || 'root'}>
                      <span className="selected-source-icon"><FolderOpen /></span>
                      <div>
                        <strong>{sourceName(source)}</strong>
                        <small title={source || '全部共享空间'}>{source || '全部共享空间'}</small>
                        <em><Check />包含全部子目录</em>
                      </div>
                      <button type="button" aria-label={`移除 ${sourceName(source)}`} title="移除来源，不会删除原图" onClick={() => updateSources(settings.sources.filter((item) => item !== source))}><X /></button>
                    </div>
                  ))}
                  <div className="source-selection-add">＋ 还可从左侧继续勾选文件夹</div>
                </>
              )}
            </div>

            <div className="source-action-area">
              <div className="source-action-summary"><span>准备索引</span><strong>{settings.sources.length} 个来源</strong></div>
              <button className="button button-primary full-width scan-button" type="button" disabled={scanning || status.running || settings.sources.length === 0} onClick={() => void scan()}>
                {scanning || status.running ? <LoaderCircle className="spin" /> : <ScanLine />}
                {status.running ? '正在扫描照片库' : settings.sources.length === 0 ? '请先选择文件夹' : '保存并扫描照片库'}
              </button>
              <small className="source-action-hint">保存当前设置并重新索引所选范围，原图始终只读。</small>
              {status.running && <div className="scan-progress"><div><span>已发现 {status.discovered} 张</span><span>已处理 {status.processed}</span></div><div className="indeterminate-track"><span /></div><small>扫描期间仍可正常播放已有照片。</small></div>}
              {actionMessage && <div className="inline-success"><CheckCircle2 />{actionMessage}</div>}
              {actionError && <div className="inline-error">{actionError}</div>}
              {status.lastError && !status.running && <div className="inline-error">上次扫描：{status.lastError}</div>}
            </div>
            </div>
          </aside>
        </div>
      </section>

      <div className="library-layout library-options">
        <section className="panel compact-panel automation-panel">
          <div className="panel-heading"><div><span className="eyebrow">AUTOMATION</span><h2>保持照片新鲜</h2></div></div>
          <div className="automation-controls">
            <SettingRow title="自动扫描" description="按设定间隔检查新增、修改和移除的照片">
              <Toggle label="自动扫描" checked={settings.library.autoScan} onChange={(checked) => onChange({ ...settings, library: { ...settings.library, autoScan: checked } })} />
            </SettingRow>
            <SettingRow title="扫描频率">
              <select className="plain-select" value={settings.library.scanIntervalMinutes} onChange={(event) => onChange({ ...settings, library: { ...settings.library, scanIntervalMinutes: Number(event.target.value) } })}>
                <option value={15}>每 15 分钟</option><option value={30}>每 30 分钟</option><option value={60}>每小时</option><option value={360}>每 6 小时</option><option value={1440}>每天</option>
              </select>
            </SettingRow>
          </div>
        </section>
        <div className="library-side">
          <section className="safety-note"><ShieldCheck /><div><strong>原图安全是默认行为</strong><p>照片目录以只读方式挂载。收藏、隐藏和设置只写入 Frameo 自己的数据库，绝不重命名或删除原图。</p></div></section>
          <section className="format-note"><span>支持格式</span><p>JPG、PNG、WebP、AVIF、TIFF、BMP（8/24/32 位无压缩）</p><p>实况照片与手机动态照片支持动态播放，可在播放设置切换仅静态 / 静音 / 含声。</p></section>
          {system && <section className="format-note"><span>本地缓存</span><p>{formatCacheSize(system.cache.bytes)} / {formatCacheSize(system.cache.limitBytes)}，超出上限自动清理最久未使用的派生文件，原图不受影响。</p></section>}
        </div>
      </div>
      <PhotoGrid refreshKey={status.lastScanAt} onChanged={() => void refreshStatus()} />
    </div>
  );
}
