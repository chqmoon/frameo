import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { defaultSettings, type AppSettings } from '../src/features/settings/settings.schema.js';
import type { SettingsService } from '../src/features/settings/settings.service.js';
import { WeatherService } from '../src/features/weather/weather.service.js';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

function forecastResponse(temperature: number): Response {
  return new Response(JSON.stringify({
    timezone: 'Asia/Shanghai',
    current: {
      temperature_2m: temperature,
      apparent_temperature: temperature,
      relative_humidity_2m: 50,
      is_day: 1,
      weather_code: 0,
      wind_speed_10m: 5,
    },
    daily: {
      temperature_2m_max: [temperature + 3],
      temperature_2m_min: [temperature - 3],
    },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

function serviceWith(settings: AppSettings): WeatherService {
  return new WeatherService({ get: () => settings } as unknown as SettingsService);
}

function testSettings(): AppSettings {
  return structuredClone(defaultSettings);
}

describe('weather preview and cache isolation', () => {
  it('previews edited coordinates without changing persisted settings', async () => {
    const persisted = testSettings();
    const service = serviceWith(persisted);
    let requestedUrl = '';
    globalThis.fetch = (async (input: string | URL | Request) => {
      requestedUrl = String(input);
      return forecastResponse(26);
    }) as typeof fetch;
    const wuhan = { ...persisted.weather, locationName: '武汉', latitude: 30.5928, longitude: 114.3055 };

    const result = await service.preview(wuhan);

    const url = new URL(requestedUrl);
    assert.equal(url.searchParams.get('latitude'), '30.5928');
    assert.equal(url.searchParams.get('longitude'), '114.3055');
    assert.equal(result.locationName, '武汉');
    assert.equal(result.temperature, 26);
    assert.equal(persisted.weather.locationName, '北京');
  });

  it('does not reuse an in-flight request for a different city', async () => {
    const service = serviceWith(testSettings());
    const resolvers = new Map<string, (response: Response) => void>();
    globalThis.fetch = ((input: string | URL | Request) => {
      const latitude = new URL(String(input)).searchParams.get('latitude')!;
      return new Promise<Response>((resolve) => { resolvers.set(latitude, resolve); });
    }) as typeof fetch;
    const beijing = { ...defaultSettings.weather };
    const wuhan = { ...defaultSettings.weather, locationName: '武汉', latitude: 30.5928, longitude: 114.3055 };

    const beijingRequest = service.preview(beijing);
    const wuhanRequest = service.preview(wuhan);
    assert.equal(resolvers.size, 2);

    resolvers.get(String(wuhan.latitude))!(forecastResponse(26));
    assert.equal((await wuhanRequest).locationName, '武汉');
    assert.equal((await wuhanRequest).temperature, 26);
    resolvers.get(String(beijing.latitude))!(forecastResponse(-2));
    assert.equal((await beijingRequest).locationName, '北京');
    assert.equal((await beijingRequest).temperature, -2);
  });

  it('keeps cache sharing by coordinates while honoring a new display name', async () => {
    const service = serviceWith(testSettings());
    let requests = 0;
    globalThis.fetch = (async () => {
      requests += 1;
      return forecastResponse(26);
    }) as typeof fetch;
    const wuhan = { ...defaultSettings.weather, locationName: '武汉', latitude: 30.5928, longitude: 114.3055 };

    await service.preview(wuhan);
    const renamed = await service.preview({ ...wuhan, locationName: '武汉（IP）' });

    assert.equal(requests, 1);
    assert.equal(renamed.locationName, '武汉（IP）');
  });

  it('locates a public IP without returning the IP address to the browser', async () => {
    const service = serviceWith(testSettings());
    let requestedUrl = '';
    globalThis.fetch = (async (input: string | URL | Request) => {
      requestedUrl = String(input);
      return new Response(JSON.stringify({
        success: true,
        city: '武汉',
        region: '湖北',
        country: '中国',
        country_code: 'CN',
        latitude: 30.5928,
        longitude: 114.3055,
      }), { status: 200 });
    }) as typeof fetch;

    const result = await service.locate('8.8.8.8');

    assert.equal(requestedUrl, 'https://ipwho.is/8.8.8.8?lang=zh-CN');
    assert.deepEqual(result, {
      name: '武汉',
      latitude: 30.5928,
      longitude: 114.3055,
      label: '武汉 · 湖北 · 中国',
      countryCode: 'CN',
    });
    assert.equal('ip' in result, false);
  });
});
