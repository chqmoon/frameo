import { useEffect, useState } from 'react';
import { Check, CloudSun, LoaderCircle, LocateFixed, MapPin, Navigation, Search, X } from 'lucide-react';
import { api } from '../../api';
import { useWeather } from '../../hooks/useWeather';
import type { AppSettings, WeatherLocation } from '../../types';
import { SelectField, SettingRow, Toggle } from '../ui';

export function WeatherSettings({ settings, onChange }: { settings: AppSettings; onChange: (settings: AppSettings) => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<WeatherLocation[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [locating, setLocating] = useState(false);
  const [locationFeedback, setLocationFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const { weather, loading, error } = useWeather(settings);

  useEffect(() => {
    const value = query.trim();
    if (!value) {
      setResults([]);
      setSearchError('');
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(() => {
      void api.searchWeatherLocations(value).then((response) => {
        setResults(response.items);
        setSearchError(response.items.length === 0 ? '没有找到这个地点，可尝试完整行政区名称或英文名称。' : '');
      }).catch((reason: unknown) => {
        setResults([]);
        setSearchError(reason instanceof Error ? reason.message : '搜索失败');
      }).finally(() => setSearching(false));
    }, 450);
    return () => clearTimeout(timer);
  }, [query]);

  const choose = (location: WeatherLocation) => {
    onChange({
      ...settings,
      overlay: { ...settings.overlay, weather: true },
      weather: { ...settings.weather, locationName: location.name, latitude: location.latitude, longitude: location.longitude },
    });
    setQuery('');
    setResults([]);
    setSearchError('');
    setLocationFeedback(null);
  };

  const locate = async () => {
    setLocating(true);
    setLocationFeedback(null);
    try {
      const location = await api.locateWeatherByIp();
      choose(location);
      setLocationFeedback({
        tone: 'success',
        text: `已定位到${location.label || location.name}（IP 大致位置），保存后同步到所有相框。`,
      });
    } catch (reason) {
      setLocationFeedback({
        tone: 'error',
        text: reason instanceof Error ? reason.message : 'IP 定位暂时不可用，请改用城市搜索',
      });
    } finally {
      setLocating(false);
    }
  };

  return (
    <>
      <SettingRow title="显示天气" description="右上角显示天气、温度与城市；宽屏还会显示当日高低温">
        <Toggle label="显示天气" checked={settings.overlay.weather} onChange={(checked) => onChange({ ...settings, overlay: { ...settings.overlay, weather: checked } })} />
      </SettingRow>
      {settings.overlay.weather && (
        <>
          <div className="weather-admin-card">
            <div className="weather-admin-current">
              <span><CloudSun /></span>
              <div>
                {loading && !weather ? <strong>正在读取天气…</strong> : weather ? <strong>{weather.temperature}° · {weather.weatherText}</strong> : <strong>天气暂不可用</strong>}
                <small><MapPin />{weather?.locationName ?? settings.weather.locationName}{weather && ` · ${weather.low}° / ${weather.high}°`}</small>
              </div>
              {weather && <span className="weather-updated">{weather.stale ? '使用缓存' : '已更新'}<Check /></span>}
            </div>
            {error && !weather && <p className="weather-error">{error}</p>}
            <div className="weather-search-wrap">
              <div className="weather-location-actions">
                <label className="search-field weather-search">
                  {searching ? <LoaderCircle className="spin" /> : <Search />}
                  <input value={query} onChange={(event) => { setQuery(event.target.value); setLocationFeedback(null); }} placeholder="搜索省 / 市 / 县，或海外城市" aria-label="搜索天气城市" />
                  {query && <button type="button" aria-label="清空城市搜索" onClick={() => setQuery('')}><X /></button>}
                </label>
                <button type="button" className="weather-locate-button" disabled={locating} onClick={() => void locate()} title="通过公网 IP 获取大致城市，仅主动点击时查询一次，不持续跟踪">
                  {locating ? <LoaderCircle className="spin" /> : <LocateFixed />}
                  <span>{locating ? '正在定位' : 'IP 自动定位'}</span>
                </button>
              </div>
              {(results.length > 0 || searchError) && (
                <div className="weather-search-results">
                  {results.map((result) => (
                    <button type="button" key={`${result.latitude},${result.longitude}`} onClick={() => choose(result)}>
                      <Navigation /><span><strong>{result.name}</strong><small>{result.label}</small></span>
                    </button>
                  ))}
                  {searchError && <p>{searchError}</p>}
                </div>
              )}
            </div>
            {locationFeedback && <p className={`weather-location-feedback ${locationFeedback.tone}`}>{locationFeedback.text}</p>}
          </div>
          <SettingRow title="刷新频率" description="服务端缓存天气；多个相框不会重复请求">
            <SelectField label="天气刷新频率" value={settings.weather.refreshMinutes} options={[
              { value: 15, label: '每 15 分钟' }, { value: 30, label: '每 30 分钟' },
              { value: 60, label: '每小时' }, { value: 120, label: '每 2 小时' },
            ]} onChange={(value) => onChange({ ...settings, weather: { ...settings.weather, refreshMinutes: value } })} />
          </SettingRow>
          <p className="settings-footnote">天气：Open-Meteo · 行政区划：国家统计局 2023（modood/Administrative-divisions-of-China，WTFPL）· 坐标：中央气象台</p>
        </>
      )}
    </>
  );
}
