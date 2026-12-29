import type { AppSettings, DirectoryListing, LibraryStatus, Photo, PhotoList, SystemStatus, WeatherData, WeatherLocation } from './types';

export class ApiError extends Error {
  constructor(message: string, public readonly status: number, public readonly requestId?: string) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  if (!response.ok) {
    let message = `请求失败 (${response.status})`;
    let requestId: string | undefined;
    try {
      const body = await response.json() as { error?: { message?: string; requestId?: string } };
      message = body.error?.message ?? message;
      requestId = body.error?.requestId;
    } catch {
      // Keep the HTTP fallback message for non-JSON responses.
    }
    throw new ApiError(message, response.status, requestId);
  }
  return response.json() as Promise<T>;
}

export const api = {
  health: () => request<{ status: string; service: string; version: string; uptimeSeconds: number }>('/health'),
  settings: () => request<AppSettings>('/api/settings'),
  saveSettings: (settings: AppSettings) => request<AppSettings>('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  }),
  status: () => request<LibraryStatus>('/api/library/status'),
  systemStatus: () => request<SystemStatus>('/api/system/status'),
  browse: (path = '') => request<DirectoryListing>(`/api/fs?path=${encodeURIComponent(path)}`),
  scan: () => request<{ message: string; status: LibraryStatus }>('/api/library/scan', { method: 'POST' }),
  playlist: () => request<{ items: Photo[]; total: number; generatedAt: string; truncated: boolean }>('/api/playlist'),
  photos: (page: number, view: string, search: string) => request<PhotoList>(
    `/api/photos?page=${page}&pageSize=48&view=${encodeURIComponent(view)}&search=${encodeURIComponent(search)}`,
  ),
  weather: () => request<WeatherData | { enabled: false }>('/api/weather'),
  previewWeather: (weather: AppSettings['weather']) => request<WeatherData>('/api/weather/preview', {
    method: 'POST',
    body: JSON.stringify(weather),
  }),
  locateWeatherByIp: () => request<WeatherLocation>('/api/weather/ip-location'),
  searchWeatherLocations: (query: string) => request<{ items: WeatherLocation[] }>(`/api/weather/search?q=${encodeURIComponent(query)}`),
  updatePhoto: (id: string, patch: { hidden?: boolean; favorite?: boolean }) => request<Photo>(`/api/photos/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  }),
};

export function displayUrl(photo: Photo, viewport = { width: window.innerWidth, height: window.innerHeight }): string {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.min(3840, Math.max(320, Math.round(viewport.width * ratio)));
  const height = Math.min(2160, Math.max(240, Math.round(viewport.height * ratio)));
  return `${photo.url}&w=${width}&h=${height}`;
}
