import { realpathSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { BadRequestError, NotFoundError } from './errors.js';

export function normalizeRelativePath(input: string): string {
  const normalized = input.replaceAll('\\', '/').replace(/^\/+|\/+$/g, '');
  if (normalized === '' || normalized === '.') return '';
  if (isAbsolute(input) || normalized.split('/').some((part) => part === '..' || part === '.')) {
    throw new BadRequestError('路径必须位于照片根目录内');
  }
  return normalized;
}

export function isInside(base: string, candidate: string): boolean {
  const rel = relative(base, candidate);
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}

export function resolvePhotoPath(base: string, input: string, mustExist = true): string {
  const relPath = normalizeRelativePath(input);
  const candidate = resolve(base, relPath);
  if (!isInside(base, candidate)) throw new BadRequestError('路径越界');

  if (!mustExist) return candidate;

  let realBase: string;
  let realCandidate: string;
  try {
    realBase = realpathSync(base);
    realCandidate = realpathSync(candidate);
  } catch {
    throw new NotFoundError('照片路径不存在');
  }
  if (!isInside(realBase, realCandidate)) throw new BadRequestError('不允许访问指向照片根目录外的链接');
  return realCandidate;
}

export function toPosixPath(input: string): string {
  return input.split(sep).join('/');
}
