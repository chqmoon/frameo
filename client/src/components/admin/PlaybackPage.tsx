import { CalendarRange, Gauge, ListOrdered, MonitorPlay, Shuffle, Sparkles } from 'lucide-react';
import { transitionOptions } from '../../constants';
import type { AppSettings } from '../../types';
import { PhotoFrame } from '../PhotoFrame';
import { RangeField, Segmented, SelectField, SettingRow, Toggle } from '../ui';

export function PlaybackPage({ settings, onChange }: { settings: AppSettings; onChange: (settings: AppSettings) => void }) {
  const playback = settings.playback;
  return (
    <div className="settings-with-preview">
      <div className="settings-column">
        <section className="panel settings-section">
          <div className="panel-heading"><div><span className="eyebrow">TRANSITION</span><h2>让照片自然衔接</h2></div><Sparkles /></div>
          <div className="transition-options">
            {transitionOptions.map((option) => (
              <button type="button" key={option.value} className={playback.transition === option.value ? 'selected' : ''} onClick={() => onChange({ ...settings, playback: { ...playback, transition: option.value } })}>
                <span className={`transition-swatch swatch-${option.value}`}><i /><i /></span>
                <div><strong>{option.label}</strong><p>{option.description}</p></div>
                <span className="radio-indicator" />
              </button>
            ))}
          </div>
          <SettingRow title="动态运镜" description="除原始平铺外，各种过渡均叠加缓慢缩放与平移；老设备可关闭以降低功耗">
            <Toggle label="动态运镜" checked={playback.motion} onChange={(checked) => onChange({ ...settings, playback: { ...playback, motion: checked } })} />
          </SettingRow>
        </section>

        <section className="panel settings-section">
          <div className="panel-heading"><div><span className="eyebrow">RHYTHM</span><h2>播放节奏</h2></div><Gauge /></div>
          <SettingRow title="每张照片停留" description="从照片加载完成后开始计时" stacked>
            <RangeField label="照片停留时间" value={playback.intervalSeconds} min={5} max={300} step={5} unit=" 秒" onChange={(value) => onChange({ ...settings, playback: { ...playback, intervalSeconds: value } })} />
          </SettingRow>
          <SettingRow title="过渡时长" description="较长的时间更柔和，较短则更利落" stacked>
            <RangeField label="过渡时长" value={playback.transitionMs} min={400} max={3000} step={100} unit=" ms" onChange={(value) => onChange({ ...settings, playback: { ...playback, transitionMs: value } })} />
          </SettingRow>
          <SettingRow title="播放顺序" description="随机播放最多选取 1,000 张；刷新照片库或重新打开时会重新洗牌">
            <SelectField label="播放顺序" value={playback.order} options={[
              { value: 'shuffle', label: '随机播放' }, { value: 'newest', label: '最新优先' },
              { value: 'oldest', label: '最早优先' }, { value: 'path', label: '按文件路径' },
            ]} onChange={(value) => onChange({ ...settings, playback: { ...playback, order: value } })} />
          </SettingRow>
          <SettingRow title="动态照片播放" description="实况照片与手机动态照片；首次播放需后台转码，之后自动缓存" stacked>
            <Segmented label="动态照片播放" value={playback.livePhotoMode} options={[
              { value: 'static', label: '仅静态' }, { value: 'silent', label: '静音动态' }, { value: 'full', label: '完整含声' },
            ]} onChange={(value) => onChange({ ...settings, playback: { ...playback, livePhotoMode: value } })} />
          </SettingRow>
        </section>

        <section className="panel settings-section">
          <div className="panel-heading"><div><span className="eyebrow">CURATION</span><h2>精选播放内容</h2></div><CalendarRange /></div>
          <SettingRow title="照片方向" stacked>
            <Segmented label="照片方向" value={settings.filters.orientation} options={[
              { value: 'all', label: '全部' }, { value: 'landscape', label: '横图' },
              { value: 'portrait', label: '竖图' }, { value: 'square', label: '方图' },
            ]} onChange={(value) => onChange({ ...settings, filters: { ...settings.filters, orientation: value } })} />
          </SettingRow>
          <SettingRow title="只播放收藏" description="在照片库中点爱心即可建立精选播放列表">
            <Toggle label="只播放收藏" checked={settings.filters.favoritesOnly} onChange={(checked) => onChange({ ...settings, filters: { ...settings.filters, favoritesOnly: checked } })} />
          </SettingRow>
          <SettingRow title="拍摄日期范围" description="留空表示不限；无 EXIF 的照片使用文件修改时间" stacked>
            <div className="date-range"><input type="date" aria-label="开始日期" value={settings.filters.dateFrom} onChange={(event) => onChange({ ...settings, filters: { ...settings.filters, dateFrom: event.target.value } })} /><span>至</span><input type="date" aria-label="结束日期" value={settings.filters.dateTo} onChange={(event) => onChange({ ...settings, filters: { ...settings.filters, dateTo: event.target.value } })} /></div>
          </SettingRow>
        </section>
      </div>
      <aside className="settings-preview">
        <div className="preview-sticky">
          <div className="section-heading"><div><span className="eyebrow">LIVE PREVIEW</span><h2>所见，即所得</h2></div><MonitorPlay /></div>
          <PhotoFrame settings={settings} />
          <div className="preview-notes"><span><Shuffle />{playback.order === 'shuffle' ? '随机选片' : '顺序选片'}</span><span><ListOrdered />{settings.filters.favoritesOnly ? '仅收藏' : '全部可见照片'}</span></div>
          <p>预览会直接应用当前修改。保存后，已打开的各设备相框也会立即收到新设置。</p>
        </div>
      </aside>
    </div>
  );
}
