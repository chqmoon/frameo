import { Clock3, CloudSun, Image, Info, Maximize, MoonStar, Monitor, RefreshCw, SunMedium } from 'lucide-react';
import { fitOptions } from '../../constants';
import type { AppSettings } from '../../types';
import { useClock } from '../../hooks/useClock';
import { PhotoFrame } from '../PhotoFrame';
import { RangeField, Segmented, SelectField, SettingRow, Toggle } from '../ui';
import { WeatherSettings } from './WeatherSettings';

export function DisplayPage({ settings, onChange }: { settings: AppSettings; onChange: (settings: AppSettings) => void }) {
  const now = useClock(30_000);
  const nightTime = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: !settings.overlay.use24Hour }).format(now);
  return (
    <div className="settings-with-preview">
      <div className="settings-column">
        <section className="panel settings-section">
          <div className="panel-heading"><div><span className="eyebrow">COMPOSITION</span><h2>每一种比例，都好看</h2></div><Image /></div>
          <div className="fit-options">
            {fitOptions.map((option) => (
              <button type="button" key={option.value} className={settings.playback.fit === option.value ? 'selected' : ''} onClick={() => onChange({ ...settings, playback: { ...settings.playback, fit: option.value } })}>
                <span className={`fit-visual fit-visual-${option.value}`}><i /></span>
                <div><strong>{option.label}</strong><p>{option.description}</p></div>
                <span className="radio-indicator" />
              </button>
            ))}
          </div>
        </section>

        <section className="panel settings-section">
          <div className="panel-heading"><div><span className="eyebrow">AMBIENCE</span><h2>画面上的信息</h2></div><Info /></div>
          <SettingRow title="时钟" description="在右下角环境卡片中显示当前时间"><Toggle label="时钟" checked={settings.overlay.clock} onChange={(checked) => onChange({ ...settings, overlay: { ...settings.overlay, clock: checked } })} /></SettingRow>
          <SettingRow title="日历卡片" description="与时钟组合显示日期、月份与星期，也可独立显示"><Toggle label="日历卡片" checked={settings.overlay.date} onChange={(checked) => onChange({ ...settings, overlay: { ...settings.overlay, date: checked } })} /></SettingRow>
          <SettingRow title="农历" description="在日历中显示农历月日与干支，完全本地计算"><Toggle label="农历" checked={settings.overlay.lunar} onChange={(checked) => onChange({ ...settings, overlay: { ...settings.overlay, lunar: checked } })} /></SettingRow>
          <SettingRow title="照片信息" description="左下角显示拍摄日期、文件名与相机"><Toggle label="照片信息" checked={settings.overlay.photoInfo} onChange={(checked) => onChange({ ...settings, overlay: { ...settings.overlay, photoInfo: checked } })} /></SettingRow>
          <SettingRow title="地理位置" description="随照片信息显示 EXIF 中已有的 GPS 坐标，不访问在线地图"><Toggle label="地理位置" checked={settings.overlay.location} onChange={(checked) => onChange({ ...settings, overlay: { ...settings.overlay, location: checked } })} /></SettingRow>
          <SettingRow title="时间制式"><Segmented label="时间制式" value={settings.overlay.use24Hour ? '24' : '12'} options={[{ value: '24', label: '24 小时' }, { value: '12', label: '12 小时' }]} onChange={(value) => onChange({ ...settings, overlay: { ...settings.overlay, use24Hour: value === '24' } })} /></SettingRow>
        </section>

        <section className="panel settings-section">
          <div className="panel-heading"><div><span className="eyebrow">LOCAL WEATHER</span><h2>天气，恰到好处</h2></div><CloudSun /></div>
          <WeatherSettings settings={settings} onChange={onChange} />
        </section>

        <section className="panel settings-section">
          <div className="panel-heading"><div><span className="eyebrow">NIGHT AMBIENT</span><h2>夜间，只留下柔光</h2></div><MoonStar /></div>
          <SettingRow title="启用夜间模式" description="到点暂停照片播放，降低视觉干扰与功耗"><Toggle label="夜间模式" checked={settings.night.enabled} onChange={(checked) => onChange({ ...settings, night: { ...settings.night, enabled: checked } })} /></SettingRow>
          {settings.night.enabled && <>
            <SettingRow title="夜间时段" stacked><div className="time-range"><input type="time" aria-label="夜间开始" value={settings.night.start} onChange={(event) => onChange({ ...settings, night: { ...settings.night, start: event.target.value } })} /><span>至</span><input type="time" aria-label="夜间结束" value={settings.night.end} onChange={(event) => onChange({ ...settings, night: { ...settings.night, end: event.target.value } })} /></div></SettingRow>
            <SettingRow title="夜间画面"><Segmented label="夜间画面" value={settings.night.mode} options={[{ value: 'clock', label: '柔光时钟' }, { value: 'black', label: '纯黑休眠' }]} onChange={(value) => onChange({ ...settings, night: { ...settings.night, mode: value } })} /></SettingRow>
            <SettingRow title="时钟亮度" description="带轻微位置漂移，减少长期固定像素显示" stacked><RangeField label="夜间亮度" value={settings.night.brightness} min={10} max={80} unit="%" onChange={(value) => onChange({ ...settings, night: { ...settings.night, brightness: value } })} /></SettingRow>
          </>}
        </section>

        <section className="panel settings-section">
          <div className="panel-heading"><div><span className="eyebrow">PERFORMANCE</span><h2>为长期运行优化</h2></div><Monitor /></div>
          <SettingRow title="输出分辨率" description="限制派生图片尺寸；原图始终保留不变"><SelectField label="输出分辨率" value={settings.display.maxResolution} options={[{ value: 1280, label: '1280 · 轻量' }, { value: 1920, label: '1920 · 高清' }, { value: 2560, label: '2560 · Retina（推荐）' }, { value: 3840, label: '3840 · 4K' }]} onChange={(value) => onChange({ ...settings, display: { ...settings.display, maxResolution: value } })} /></SettingRow>
          <SettingRow title="JPEG 质量" stacked><RangeField label="JPEG 质量" value={settings.display.quality} min={60} max={95} unit="%" onChange={(value) => onChange({ ...settings, display: { ...settings.display, quality: value } })} /></SettingRow>
          <SettingRow title="保持屏幕唤醒" description="受信任 HTTPS 且浏览器支持时使用系统 Wake Lock；否则尝试静音视频回退并显示具体原因，视频播放仍不能保证阻止熄屏"><Toggle label="保持屏幕唤醒" checked={settings.display.keepAwake} onChange={(checked) => onChange({ ...settings, display: { ...settings.display, keepAwake: checked } })} /></SettingRow>
          <SettingRow title="每日静默刷新" description="每天 03:30 刷新播放页，释放长期运行积累的内存"><Toggle label="每日静默刷新" checked={settings.display.dailyRefresh} onChange={(checked) => onChange({ ...settings, display: { ...settings.display, dailyRefresh: checked } })} /></SettingRow>
        </section>
      </div>

      <aside className="settings-preview">
        <div className="preview-sticky">
          <div className="section-heading"><div><span className="eyebrow">DISPLAY PREVIEW</span><h2>画面与夜间</h2></div><SunMedium /></div>
          <PhotoFrame settings={settings} />
          <div className="night-preview-card" style={{ '--night-opacity': settings.night.brightness / 100 } as React.CSSProperties}>
            <div><MoonStar /><span>夜间柔光预览</span></div>
            <strong>{settings.night.enabled && settings.night.mode === 'clock' ? nightTime : '— —'}</strong>
            <small>{settings.night.enabled ? `${settings.night.start} – ${settings.night.end}` : '夜间模式已关闭'}</small>
          </div>
          <div className="display-hints"><span><Maximize />建议 iPad 横屏使用</span><span><RefreshCw />设置实时同步</span><span><Clock3 />支持跨午夜时段</span></div>
        </div>
      </aside>
    </div>
  );
}
