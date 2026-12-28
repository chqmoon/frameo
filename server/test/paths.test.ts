import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { normalizeRelativePath, resolvePhotoPath } from '../src/shared/paths.js';

const temporary = mkdtempSync(join(tmpdir(), 'frameo-paths-'));
after(() => rmSync(temporary, { recursive: true, force: true }));

describe('photo path boundaries', () => {
  it('normalizes safe relative paths', () => {
    assert.equal(normalizeRelativePath('Holidays/2026'), 'Holidays/2026');
    assert.equal(normalizeRelativePath(''), '');
  });

  it('rejects traversal and absolute paths', () => {
    assert.throws(() => normalizeRelativePath('../secrets'));
    assert.throws(() => normalizeRelativePath('/etc/passwd'));
  });

  it('resolves existing files inside the photo root', () => {
    writeFileSync(join(temporary, 'photo.jpg'), 'test');
    assert.equal(resolvePhotoPath(temporary, 'photo.jpg'), join(temporary, 'photo.jpg'));
    assert.throws(() => resolvePhotoPath(temporary, 'missing.jpg'));
  });
});
