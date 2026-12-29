import { z } from 'zod';

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, '请使用 HH:mm 时间格式');

export const weatherSettingsSchema = z.object({
  locationName: z.string().min(1).max(80),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  refreshMinutes: z.number().int().min(15).max(180),
});

export const settingsSchema = z.object({
  sources: z.array(z.string().max(500)).max(50),
  playback: z.object({
    intervalSeconds: z.number().int().min(5).max(300),
    transition: z.enum(['kenburns', 'fade', 'slide', 'depth', 'reveal', 'iris', 'random']),
    transitionMs: z.number().int().min(400).max(3000),
    order: z.enum(['shuffle', 'newest', 'oldest', 'path']),
    fit: z.enum(['blur', 'contain', 'cover', 'tile']),
    motion: z.boolean(),
    livePhotoMode: z.enum(['static', 'silent', 'full']).default('silent'),
  }),
  filters: z.object({
    orientation: z.enum(['all', 'landscape', 'portrait', 'square']),
    favoritesOnly: z.boolean(),
    dateFrom: z.string().max(10),
    dateTo: z.string().max(10),
  }),
  overlay: z.object({
    clock: z.boolean(),
    date: z.boolean(),
    photoInfo: z.boolean(),
    location: z.boolean(),
    lunar: z.boolean(),
    weather: z.boolean(),
    use24Hour: z.boolean(),
  }),
  night: z.object({
    enabled: z.boolean(),
    start: timeSchema,
    end: timeSchema,
    mode: z.enum(['clock', 'black']),
    brightness: z.number().int().min(10).max(80),
  }),
  weather: weatherSettingsSchema,
  display: z.object({
    maxResolution: z.union([z.literal(1280), z.literal(1920), z.literal(2560), z.literal(3840)]),
    quality: z.number().int().min(60).max(95),
    keepAwake: z.boolean(),
    dailyRefresh: z.boolean(),
  }),
  library: z.object({
    autoScan: z.boolean(),
    scanIntervalMinutes: z.number().int().min(15).max(1440),
  }),
}).strict();

export const settingsPatchSchema = settingsSchema.deepPartial();
export type AppSettings = z.infer<typeof settingsSchema>;
export type SettingsPatch = z.infer<typeof settingsPatchSchema>;

export const defaultSettings: AppSettings = {
  sources: [],
  playback: {
    intervalSeconds: 15,
    transition: 'kenburns',
    transitionMs: 1400,
    order: 'shuffle',
    fit: 'blur',
    motion: true,
    livePhotoMode: 'silent',
  },
  filters: {
    orientation: 'all',
    favoritesOnly: false,
    dateFrom: '',
    dateTo: '',
  },
  overlay: {
    clock: true,
    date: true,
    photoInfo: true,
    location: true,
    lunar: true,
    weather: true,
    use24Hour: true,
  },
  night: {
    enabled: true,
    start: '23:00',
    end: '07:00',
    mode: 'clock',
    brightness: 35,
  },
  weather: {
    locationName: '北京',
    latitude: 39.9042,
    longitude: 116.4074,
    refreshMinutes: 30,
  },
  display: {
    maxResolution: 2560,
    quality: 84,
    keepAwake: true,
    dailyRefresh: true,
  },
  library: {
    autoScan: true,
    scanIntervalMinutes: 60,
  },
};
