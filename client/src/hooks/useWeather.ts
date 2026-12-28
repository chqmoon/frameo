import { useEffect, useState } from 'react';
import { api } from '../api';
import type { AppSettings, WeatherData } from '../types';

export function useWeather(settings: AppSettings): { weather: WeatherData | null; loading: boolean; error: string } {
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(settings.overlay.weather);
  const [error, setError] = useState('');
  const enabled = settings.overlay.weather;
  const locationName = settings.weather.locationName;
  const latitude = settings.weather.latitude;
  const longitude = settings.weather.longitude;
  const refreshMinutes = settings.weather.refreshMinutes;

  useEffect(() => {
    let active = true;
    if (!enabled) {
      setWeather(null);
      setLoading(false);
      setError('');
      return () => { active = false; };
    }
    const load = async () => {
      try {
        const result = await api.previewWeather({ locationName, latitude, longitude, refreshMinutes });
        if (!active) return;
        setWeather(result);
        setError('');
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : '天气暂不可用');
      } finally {
        if (active) setLoading(false);
      }
    };
    setWeather(null);
    setError('');
    setLoading(true);
    void load();
    const timer = setInterval(() => void load(), refreshMinutes * 60_000);
    return () => { active = false; clearInterval(timer); };
  }, [enabled, locationName, latitude, longitude, refreshMinutes]);

  return { weather, loading, error };
}
