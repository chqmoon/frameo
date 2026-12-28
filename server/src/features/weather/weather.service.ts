import { z } from 'zod';
import { AppError } from '../../shared/errors.js';
import { searchChinaLocations } from './local-search.js';
import type { AppSettings } from '../settings/settings.schema.js';
import type { SettingsService } from '../settings/settings.service.js';

type WeatherSettings = AppSettings['weather'];

const forecastSchema = z.object({
  timezone: z.string(),
  current: z.object({
    temperature_2m: z.number(),
    apparent_temperature: z.number(),
    relative_humidity_2m: z.number(),
    is_day: z.number(),
    weather_code: z.number(),
    wind_speed_10m: z.number(),
  }),
  daily: z.object({
    temperature_2m_max: z.array(z.number()).min(1),
    temperature_2m_min: z.array(z.number()).min(1),
  }),
});

const geocodingSchema = z.object({
  results: z.array(z.object({
    name: z.string(),
    latitude: z.number(),
    longitude: z.number(),
    country: z.string().optional(),
    admin1: z.string().optional(),
    country_code: z.string().optional(),
  })).optional(),
});

const ipLocationSchema = z.object({
  success: z.boolean(),
  city: z.string().nullable().optional(),
  region: z.string().nullable().optional(),
  country: z.string().nullable().optional(),
  country_code: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
});

export interface WeatherResult {
  enabled: boolean;
  locationName: string;
  timezone: string;
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  windSpeed: number;
  weatherCode: number;
  weatherText: string;
  icon: string;
  isDay: boolean;
  high: number;
  low: number;
  updatedAt: string;
  stale: boolean;
}

const weatherLabels: Record<number, string> = {
  0: '晴朗', 1: '大部晴朗', 2: '局部多云', 3: '阴天', 45: '有雾', 48: '雾凇',
  51: '轻毛毛雨', 53: '毛毛雨', 55: '浓毛毛雨', 56: '冻毛毛雨', 57: '强冻毛毛雨',
  61: '小雨', 63: '中雨', 65: '大雨', 66: '冻雨', 67: '强冻雨',
  71: '小雪', 73: '中雪', 75: '大雪', 77: '雪粒', 80: '小阵雨', 81: '阵雨', 82: '强阵雨',
  85: '小阵雪', 86: '强阵雪', 95: '雷暴', 96: '雷暴伴冰雹', 99: '强雷暴伴冰雹',
};

export function describeWeather(code: number, isDay: boolean) {
  let icon = 'cloud';
  if (code === 0 || code === 1) icon = isDay ? 'sun' : 'moon';
  else if (code === 2) icon = isDay ? 'cloud-sun' : 'cloud-moon';
  else if ([45, 48].includes(code)) icon = 'fog';
  else if ([51, 53, 55, 56, 57].includes(code)) icon = 'drizzle';
  else if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) icon = 'rain';
  else if ([71, 73, 75, 77, 85, 86].includes(code)) icon = 'snow';
  else if ([95, 96, 99].includes(code)) icon = 'storm';
  return { text: weatherLabels[code] ?? '天气变化中', icon };
}

export class WeatherService {
  private cache = new Map<string, { expiresAt: number; value: WeatherResult }>();
  private pending = new Map<string, Promise<WeatherResult>>();

  constructor(private readonly settings: SettingsService) {}

  async get(): Promise<WeatherResult | { enabled: false }> {
    const current = this.settings.get();
    if (!current.overlay.weather) return { enabled: false };
    return this.resolve(current.weather);
  }

  async preview(weather: WeatherSettings): Promise<WeatherResult> {
    return this.resolve(weather);
  }

  private async resolve(weather: WeatherSettings): Promise<WeatherResult> {
    const key = `${weather.latitude},${weather.longitude}`;
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return { ...cached.value, locationName: weather.locationName };
    }
    const pending = this.pending.get(key);
    if (pending) return pending.then((value) => ({ ...value, locationName: weather.locationName }));

    const request = this.fetchForecast(weather).then((value) => {
      this.cache.set(key, {
        expiresAt: Date.now() + weather.refreshMinutes * 60_000,
        value,
      });
      return value;
    }).catch((error: unknown) => {
      const previous = this.cache.get(key);
      if (previous) return { ...previous.value, stale: true };
      throw new AppError(503, 'WEATHER_UNAVAILABLE', '暂时无法获取天气，照片播放不受影响', {
        source: error instanceof Error ? error.message : String(error),
      });
    }).finally(() => { this.pending.delete(key); });
    this.pending.set(key, request);
    return request.then((value) => ({ ...value, locationName: weather.locationName }));
  }

  async search(query: string) {
    const local = searchChinaLocations(query);
    if (local.length > 0) return local;

    const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
    url.searchParams.set('name', query);
    url.searchParams.set('count', '8');
    url.searchParams.set('language', 'zh');
    url.searchParams.set('format', 'json');
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new AppError(503, 'GEOCODING_UNAVAILABLE', '城市搜索暂时不可用，请稍后重试');
    const body = geocodingSchema.parse(await response.json());
    return (body.results ?? []).map((result) => ({
      name: result.name,
      latitude: result.latitude,
      longitude: result.longitude,
      label: [result.name, result.admin1, result.country].filter(Boolean).join(' · '),
      countryCode: result.country_code ?? '',
    }));
  }

  async locate(publicIp?: string) {
    const target = publicIp ? `/${encodeURIComponent(publicIp)}` : '/';
    const response = await fetch(`https://ipwho.is${target}?lang=zh-CN`, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new AppError(503, 'IP_LOCATION_UNAVAILABLE', 'IP 定位服务暂时不可用，请稍后重试或改用城市搜索');
    const body = ipLocationSchema.parse(await response.json());
    const city = body.city?.trim();
    const region = body.region?.trim();
    const country = body.country?.trim();
    const name = city || region || country;
    if (!body.success || typeof body.latitude !== 'number' || typeof body.longitude !== 'number' || !name) {
      throw new AppError(503, 'IP_LOCATION_UNAVAILABLE', '当前公网 IP 无法判断城市，请改用城市搜索');
    }
    return {
      name,
      latitude: body.latitude,
      longitude: body.longitude,
      label: [...new Set([city, region, country].filter(Boolean))].join(' · '),
      countryCode: body.country_code ?? '',
    };
  }

  private async fetchForecast(weather: WeatherSettings): Promise<WeatherResult> {
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', String(weather.latitude));
    url.searchParams.set('longitude', String(weather.longitude));
    url.searchParams.set('current', 'temperature_2m,apparent_temperature,relative_humidity_2m,is_day,weather_code,wind_speed_10m');
    url.searchParams.set('daily', 'temperature_2m_max,temperature_2m_min');
    url.searchParams.set('timezone', 'auto');
    url.searchParams.set('forecast_days', '1');
    const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
    if (!response.ok) throw new Error(`Open-Meteo returned ${response.status}`);
    const body = forecastSchema.parse(await response.json());
    const isDay = body.current.is_day === 1;
    const description = describeWeather(body.current.weather_code, isDay);
    return {
      enabled: true,
      locationName: weather.locationName,
      timezone: body.timezone,
      temperature: Math.round(body.current.temperature_2m),
      apparentTemperature: Math.round(body.current.apparent_temperature),
      humidity: Math.round(body.current.relative_humidity_2m),
      windSpeed: Math.round(body.current.wind_speed_10m),
      weatherCode: body.current.weather_code,
      weatherText: description.text,
      icon: description.icon,
      isDay,
      high: Math.round(body.daily.temperature_2m_max[0] ?? body.current.temperature_2m),
      low: Math.round(body.daily.temperature_2m_min[0] ?? body.current.temperature_2m),
      updatedAt: new Date().toISOString(),
      stale: false,
    };
  }
}
