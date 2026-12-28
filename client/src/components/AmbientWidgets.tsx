import {
  Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudMoon, CloudRain,
  CloudSnow, CloudSun, Moon, Sun,
} from 'lucide-react';
import { Solar } from 'lunar-javascript';
import type { AppSettings } from '../types';
import { useWeather } from '../hooks/useWeather';

const weatherIcons = {
  sun: Sun,
  moon: Moon,
  'cloud-sun': CloudSun,
  'cloud-moon': CloudMoon,
  cloud: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  snow: CloudSnow,
  storm: CloudLightning,
};

export function WeatherWidget({ settings }: { settings: AppSettings }) {
  const { weather, loading } = useWeather(settings);
  if (!settings.overlay.weather) return null;
  if (loading && !weather) return <div className="frame-weather weather-loading"><Cloud /><span>—°</span><small>读取天气</small></div>;
  if (!weather) return null;
  const Icon = weatherIcons[weather.icon as keyof typeof weatherIcons] ?? Cloud;
  return (
    <div className={`frame-weather ${weather.stale ? 'weather-stale' : ''}`} aria-label={`${weather.locationName}，${weather.weatherText}，${weather.temperature}度`}>
      <Icon />
      <span className="weather-temperature">{weather.temperature}°</span>
      <div className="weather-copy"><strong>{weather.weatherText}</strong><small>{weather.locationName}</small></div>
      <span className="weather-divider" />
      <div className="weather-range"><span>{weather.high}°</span><small>{weather.low}°</small></div>
    </div>
  );
}

export function CalendarWidget({ settings, now, timeText }: { settings: AppSettings; now: Date; timeText: string }) {
  const showDate = settings.overlay.date;
  if (!settings.overlay.clock && !showDate) return null;
  const lunar = showDate && settings.overlay.lunar ? Solar.fromDate(now).getLunar() : null;
  const month = new Intl.DateTimeFormat('zh-CN', { month: 'long' }).format(now);
  const weekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'long' }).format(now);
  return (
    <div className={`frame-ambient ${settings.overlay.clock ? '' : 'date-only'} ${showDate ? '' : 'clock-only'}`}>
      {settings.overlay.clock && (
        <div className="frame-clock" aria-label={`当前时间 ${timeText}`}>
          <span>{timeText}</span>
        </div>
      )}
      {settings.overlay.clock && showDate && <span className="ambient-divider" />}
      {showDate && (
        <div className="frame-calendar" aria-label={`${month}${now.getDate()}日，${weekday}`}>
          <span className="calendar-day">{now.getDate()}</span>
          <div className="calendar-copy">
            <strong>{month}<i />{weekday}</strong>
            {lunar && <small>{lunar.getYearInGanZhi()}年 · {lunar.getMonthInChinese()}月{lunar.getDayInChinese()}</small>}
          </div>
        </div>
      )}
    </div>
  );
}

export function lunarDateText(date: Date): string {
  const lunar = Solar.fromDate(date).getLunar();
  return `${lunar.getMonthInChinese()}月${lunar.getDayInChinese()}`;
}
