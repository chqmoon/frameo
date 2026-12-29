import type { FastifyBaseLogger } from 'fastify';
import type { AppDatabase } from '../../db.js';
import { eventBus } from '../../shared/events.js';
import { normalizeRelativePath } from '../../shared/paths.js';
import { defaultSettings, settingsSchema, type AppSettings, type SettingsPatch } from './settings.schema.js';

export class SettingsService {
  constructor(private readonly db: AppDatabase, private readonly log?: FastifyBaseLogger) {}

  get(): AppSettings {
    const row = this.db.prepare("SELECT value FROM settings WHERE key = 'app'").get() as { value: string } | undefined;
    if (!row) return structuredClone(defaultSettings);
    try {
      const stored = JSON.parse(row.value) as SettingsPatch;
      return settingsSchema.parse(this.merge(structuredClone(defaultSettings), stored));
    } catch {
      return structuredClone(defaultSettings);
    }
  }

  update(patch: SettingsPatch): AppSettings {
    const current = this.get();
    const merged = this.merge(current, patch);
    if (merged.sources) {
      merged.sources = [...new Set(merged.sources.map(normalizeRelativePath))];
    }
    if (merged.filters?.dateFrom && merged.filters?.dateTo && merged.filters.dateFrom > merged.filters.dateTo) {
      [merged.filters.dateFrom, merged.filters.dateTo] = [merged.filters.dateTo, merged.filters.dateFrom];
    }
    const next = settingsSchema.parse(merged);
    this.db.prepare(`
      INSERT INTO settings (key, value, updated_at) VALUES ('app', ?, datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
    `).run(JSON.stringify(next));
    eventBus.publish({ type: 'settings', data: next });
    const sections = (Object.keys(next) as Array<keyof AppSettings>)
      .filter((key) => JSON.stringify(next[key]) !== JSON.stringify(current[key]));
    if (sections.length > 0) this.log?.info({ sections: sections.join(', ') }, '设置已更新并实时生效');
    return next;
  }

  private merge<T>(target: T, patch: unknown): T {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return target;
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      const targetRecord = target as Record<string, unknown>;
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        const existing = targetRecord[key];
        targetRecord[key] = this.merge(
          existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {},
          value,
        );
      } else {
        targetRecord[key] = value;
      }
    }
    return target;
  }
}
