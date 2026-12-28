import type { AppSettings } from './types';

export function isNightMode(night: AppSettings['night'], now: Date): boolean {
  if (!night.enabled) return false;
  const current = now.getHours() * 60 + now.getMinutes();
  const [startHour = 23, startMinute = 0] = night.start.split(':').map(Number);
  const [endHour = 7, endMinute = 0] = night.end.split(':').map(Number);
  const start = startHour * 60 + startMinute;
  const end = endHour * 60 + endMinute;
  if (start === end) return true;
  return start > end ? current >= start || current < end : current >= start && current < end;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index > 2 ? 1 : 0)} ${units[index]}`;
}

export function formatPhotoDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: 'long', day: 'numeric',
  }).format(date);
}

export function sourceName(path: string): string {
  return path.split('/').filter(Boolean).pop() || '所有共享文件夹';
}
