export type Transition = 'kenburns' | 'fade' | 'slide' | 'depth' | 'reveal' | 'iris' | 'random';
export type FitMode = 'blur' | 'contain' | 'cover' | 'tile';
export type LivePhotoMode = 'static' | 'silent' | 'full';

export interface SystemStatus {
  version: string;
  uptimeSeconds: number;
  memoryRssBytes: number;
  photos: number;
  motionPhotos: number;
  cache: {
    files: number;
    bytes: number;
    imageFiles: number;
    imageBytes: number;
    motionFiles: number;
    motionBytes: number;
    limitBytes: number;
  };
  motion: { ffmpeg: string | null; transcodes: number; failures: number; cacheHits: number };
}

export interface AppSettings {
  sources: string[];
  playback: {
    intervalSeconds: number;
    transition: Transition;
    transitionMs: number;
    order: 'shuffle' | 'newest' | 'oldest' | 'path';
    fit: FitMode;
    motion: boolean;
    livePhotoMode: LivePhotoMode;
  };
  filters: {
    orientation: 'all' | 'landscape' | 'portrait' | 'square';
    favoritesOnly: boolean;
    dateFrom: string;
    dateTo: string;
  };
  overlay: {
    clock: boolean;
    date: boolean;
    photoInfo: boolean;
    location: boolean;
    lunar: boolean;
    weather: boolean;
    use24Hour: boolean;
  };
  night: {
    enabled: boolean;
    start: string;
    end: string;
    mode: 'clock' | 'black';
    brightness: number;
  };
  weather: {
    locationName: string;
    latitude: number;
    longitude: number;
    refreshMinutes: number;
  };
  display: {
    maxResolution: 1280 | 1920 | 2560 | 3840;
    quality: number;
    keepAwake: boolean;
    dailyRefresh: boolean;
  };
  library: {
    autoScan: boolean;
    scanIntervalMinutes: number;
  };
}

export interface Photo {
  id: string;
  path: string;
  filename: string;
  directory: string;
  width: number;
  height: number;
  takenAt: string;
  camera: string | null;
  lens: string | null;
  latitude: number | null;
  longitude: number | null;
  hidden: boolean;
  favorite: boolean;
  hasMotion: boolean;
  url: string;
  thumbUrl: string;
}

export interface LibraryStatus {
  state: 'idle' | 'running' | 'complete' | 'error';
  running: boolean;
  discovered: number;
  processed: number;
  added: number;
  updated: number;
  errors: number;
  startedAt: string | null;
  finishedAt: string | null;
  lastScanAt: string | null;
  lastError: string | null;
  photos: number;
  visiblePhotos: number;
  favorites: number;
  selectedSources: number;
  formats: string[];
}

export interface DirectoryListing {
  path: string;
  parent: string | null;
  directories: Array<{ name: string; path: string }>;
  directPhotos: number;
}

export interface WeatherData {
  enabled: true;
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

export interface WeatherLocation {
  name: string;
  latitude: number;
  longitude: number;
  label: string;
  countryCode: string;
}

export interface PhotoList {
  items: Photo[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
}
