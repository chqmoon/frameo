const LEVEL_NAMES: Record<number, string> = {
  10: 'TRACE',
  20: 'DEBUG',
  30: 'INFO',
  40: 'WARN',
  50: 'ERROR',
  60: 'FATAL',
};

const STRUCTURED_KEYS = new Set(['level', 'time', 'pid', 'hostname', 'msg', 'reqId', 'req', 'res', 'responseTime', 'err']);
const MAX_VALUE_LENGTH = 240;

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

export function formatTimestamp(time: number): string {
  const date = new Date(time);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} `
    + `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function stringifyValue(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  let text = '';
  try {
    text = JSON.stringify(value);
  } catch {
    text = String(value);
  }
  return text.length > MAX_VALUE_LENGTH ? `${text.slice(0, MAX_VALUE_LENGTH)}…` : text;
}

/** Converts one pino JSON record into a single human-readable line for `docker logs`. */
export function formatLogLine(line: string): string {
  const trimmed = line.trim();
  if (!trimmed) return '';
  let record: Record<string, unknown>;
  try {
    record = JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    return trimmed;
  }
  if (!record || typeof record !== 'object' || Array.isArray(record)) return trimmed;

  const level = LEVEL_NAMES[record.level as number] ?? 'INFO';
  const time = formatTimestamp(typeof record.time === 'number' ? record.time : Date.now());
  const message = typeof record.msg === 'string' ? record.msg : '';
  const fields: string[] = [];
  for (const [key, value] of Object.entries(record)) {
    if (STRUCTURED_KEYS.has(key) || value === undefined) continue;
    fields.push(`${key}=${stringifyValue(value)}`);
  }

  let output = `${time} ${level.padEnd(5)} ${message}${fields.length > 0 ? ` · ${fields.join(' ')}` : ''}`;
  const error = record.err as { message?: string; stack?: string } | undefined;
  if (error?.message) output += ` · 原因：${error.message}`;
  if (error?.stack) {
    const frames = error.stack.split('\n').slice(1, 4).map((frame) => frame.trim()).filter(Boolean);
    if (frames.length > 0) output += `\n${frames.join('\n')}`;
  }
  return output;
}

export interface LogStream {
  write(line: string): void;
}

/** pino destination that prints one concise line per record instead of raw JSON. */
export function createPrettyStream(write: (text: string) => void = (text) => process.stdout.write(text)): LogStream {
  return {
    write(line: string) {
      const formatted = formatLogLine(line);
      if (formatted) write(`${formatted}\n`);
    },
  };
}
