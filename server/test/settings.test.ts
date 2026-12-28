import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { defaultSettings, settingsPatchSchema, settingsSchema } from '../src/features/settings/settings.schema.js';

 describe('settings schema', () => {
  it('provides a valid production-safe default configuration', () => {
    assert.deepEqual(settingsSchema.parse(defaultSettings), defaultSettings);
    assert.equal(defaultSettings.playback.transition, 'kenburns');
    assert.equal(defaultSettings.sources.length, 0);
  });

  it('accepts partial nested updates without dropping defaults', () => {
    const patch = settingsPatchSchema.parse({ playback: { intervalSeconds: 30 } });
    assert.equal(patch.playback?.intervalSeconds, 30);
    assert.equal(patch.playback?.transition, undefined);
  });

  it('accepts the new cinematic transitions and rejects unknown effects', () => {
    for (const transition of ['depth', 'reveal', 'iris'] as const) {
      const patch = settingsPatchSchema.parse({ playback: { transition } });
      assert.equal(patch.playback?.transition, transition);
    }
    assert.throws(() => settingsPatchSchema.parse({ playback: { transition: 'unknown' } }));
  });

  it('rejects unsafe or impractical values', () => {
    assert.throws(() => settingsPatchSchema.parse({ playback: { intervalSeconds: 1 } }));
    assert.throws(() => settingsPatchSchema.parse({ night: { start: '25:00' } }));
    assert.throws(() => settingsPatchSchema.parse({ display: { maxResolution: 4000 } }));
  });
});
