import { useEffect, useState } from 'react';
import { ArrowRight, CalendarDays, CheckCircle2, FolderOpen, Images, MoonStar, ScanLine } from 'lucide-react';
import { api } from '../../api';
import { fitOptions, transitionOptions } from '../../constants';
import type { AppSettings, LibraryStatus, Photo } from '../../types';
import { PhotoFrame } from '../PhotoFrame';
import { SelectField, SettingRow, Toggle } from '../ui';
import type { AdminTab } from './Sidebar';

export function Dashboard({ settings, onChange, status, onTab }: {
  settings: AppSettings;
  onChange: (settings: AppSettings) => void;
  status: LibraryStatus;
  onTab: (tab: AdminTab) => void;
}) {
  const [recent, setRecent] = useState<Photo[]>([]);

  useEffect(() => {
    let active = true;
    void api.photos(1, 'all', '').then((result) => { if (active) setRecent(result.items.slice(0, 6)); }).catch(() => undefined);
    return () => { active = false; };
  }, [status.lastScanAt, status.photos]);

  const transition = transitionOptions.find((item) => item.value === settings.playback.transition) ?? transitionOptions[0];
  const lastScan = status.lastScanAt
    ? new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(status.lastScanAt))
    : '尚未扫描';

  return (
    <div className="dashboard-page">
      <section className="overview-grid">
        <div className="preview-panel">
          <div className="panel-heading floating-heading">
            <div><span className="eyebrow">LIVE CANVAS</span><h2>此刻的相框</h2></div>
            <a href="/frame" target="_blank" rel="noreferrer" className="text-link">全屏查看<ArrowRight /></a>
          </div>
          <PhotoFrame settings={settings} onOpenSettings={() => onTab('library')} />
          <div className="preview-caption"><span><span className="live-dot" />与相框播放效果一致</span><small>{transition.label} · {settings.playback.intervalSeconds} 秒/张</small></div>
        </div>

        <div className="quick-panel panel">
          <div className="panel-heading"><div><span className="eyebrow">QUICK TUNE</span><h2>快速调整</h2></div></div>
          <SettingRow title="过渡效果" description={transition.description} stacked>
            <SelectField
              label="过渡效果"
              value={settings.playback.transition}
              options={transitionOptions.map(({ value, label }) => ({ value, label }))}
              onChange={(value) => onChange({ ...settings, playback: { ...settings.playback, transition: value } })}
            />
          </SettingRow>
          <SettingRow title="画面适配" stacked>
            <SelectField
              label="画面适配"
              value={settings.playback.fit}
              options={fitOptions.map(({ value, label }) => ({ value, label }))}
              onChange={(value) => onChange({ ...settings, playback: { ...settings.playback, fit: value } })}
            />
          </SettingRow>
          <SettingRow title="显示时钟" description="在画面右下角显示时间与日期">
            <Toggle label="显示时钟" checked={settings.overlay.clock} onChange={(checked) => onChange({ ...settings, overlay: { ...settings.overlay, clock: checked } })} />
          </SettingRow>
          <SettingRow title="夜间模式" description={`${settings.night.start} – ${settings.night.end}`}>
            <Toggle label="夜间模式" checked={settings.night.enabled} onChange={(checked) => onChange({ ...settings, night: { ...settings.night, enabled: checked } })} />
          </SettingRow>
          <button className="button button-secondary full-width" type="button" onClick={() => onTab('playback')}>全部播放设置<ArrowRight /></button>
        </div>
      </section>

      <section className="stats-strip" aria-label="照片库统计">
        <div><span className="stat-icon"><Images /></span><p>可播放照片</p><strong>{status.visiblePhotos.toLocaleString('zh-CN')}</strong><small>张</small></div>
        <div><span className="stat-icon"><FolderOpen /></span><p>相册文件夹</p><strong>{status.selectedSources}</strong><small>个</small></div>
        <div><span className="stat-icon"><CheckCircle2 /></span><p>我的收藏</p><strong>{status.favorites}</strong><small>张</small></div>
        <div><span className="stat-icon"><CalendarDays /></span><p>上次同步</p><strong className="stat-time">{lastScan}</strong></div>
      </section>

      {status.photos === 0 ? (
        <section className="onboarding panel">
          <div><span className="eyebrow">FIRST MOMENT</span><h2>三步，让第一段回忆上屏</h2><p>Frameo 直接读取现有目录，不复制、不移动，也绝不修改原图。</p></div>
          <div className="onboarding-steps">
            <button type="button" onClick={() => onTab('library')}><span>01</span><FolderOpen /><strong>选择相册</strong><small>勾选 NAS 文件夹</small><ArrowRight /></button>
            <button type="button" onClick={() => onTab('library')}><span>02</span><ScanLine /><strong>扫描照片</strong><small>建立索引与缩略图</small><ArrowRight /></button>
            <a href="/frame" target="_blank" rel="noreferrer"><span>03</span><MoonStar /><strong>打开相框</strong><small>在 iPad 上沉浸展示</small><ArrowRight /></a>
          </div>
        </section>
      ) : (
        <section className="recent-section">
          <div className="section-heading"><div><span className="eyebrow">RECENT MEMORIES</span><h2>最近的回忆</h2></div><button className="text-link" type="button" onClick={() => onTab('library')}>管理照片库<ArrowRight /></button></div>
          <div className="recent-grid">
            {recent.map((photo) => <button type="button" key={photo.id} onClick={() => onTab('library')}><img src={photo.thumbUrl} alt={photo.filename} loading="lazy" /><span>{photo.filename}</span></button>)}
          </div>
        </section>
      )}
    </div>
  );
}
