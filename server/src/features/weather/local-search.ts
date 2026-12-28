import { chinaLocations } from './china-locations.js';

export interface LocalWeatherLocation {
  name: string;
  latitude: number;
  longitude: number;
  label: string;
  countryCode: string;
}

function normalize(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/\s+/g, '');
}

function splitTerms(value: string): string[] {
  const cleaned = value.trim().replace(/[\s,，、/·]+/g, ' ').trim();
  return cleaned ? cleaned.split(/\s+/).map(normalize).filter(Boolean) : [];
}

function scoreName(name: string, term: string): number {
  if (name === term) return 100;
  if (name.startsWith(term)) return 80 - Math.min(name.length - term.length, 20);
  const index = name.indexOf(term);
  if (index >= 0) return 60 - Math.min(index * 2, 20);
  return 0;
}

export function searchChinaLocations(query: string, limit = 8): LocalWeatherLocation[] {
  const terms = splitTerms(query);
  if (terms.length === 0) return [];

  const ranked: Array<{ score: number; key: string; item: LocalWeatherLocation }> = [];
  for (const entry of chinaLocations) {
    const [name, province, parent, lat, lon, code] = entry;
    const fields = [name, parent, province].filter(Boolean);
    let total = 0;
    let matchedName = false;

    for (const term of terms) {
      const primary = Math.max(...fields.map((field) => scoreName(field, term)));
      if (primary <= 0) {
        total = 0;
        break;
      }
      matchedName = matchedName || scoreName(name, term) > 0;
      total += scoreName(name, term) * 2 + primary;
    }
    if (total <= 0 || !matchedName) continue;

    if (code.length === 6) total += 4; // 县级条目优先于同名上级
    if (!parent) total += 1; // 同级并列时省市略靠前
    const label = [...new Set([name, parent, province].filter(Boolean))].join(' · ');
    const key = `${name}|${province}|${parent}|${lat}|${lon}`;
    ranked.push({
      score: total,
      key,
      item: { name, latitude: lat, longitude: lon, label, countryCode: 'CN' },
    });
  }

  ranked.sort((a, b) => b.score - a.score || a.item.label.localeCompare(b.item.label, 'zh-Hans-CN'));
  const seen = new Set<string>();
  const result: LocalWeatherLocation[] = [];
  for (const row of ranked) {
    if (seen.has(row.key)) continue;
    seen.add(row.key);
    result.push(row.item);
    if (result.length >= limit) break;
  }
  return result;
}
