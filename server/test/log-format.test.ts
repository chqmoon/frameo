import assert from 'node:assert/strict';
import test from 'node:test';
import { createPrettyStream, formatLogLine } from '../src/shared/log-format.js';

test('formatLogLine renders level, message and fields on one line', () => {
  const line = formatLogLine(JSON.stringify({
    level: 30,
    time: Date.UTC(2026, 11, 29, 7, 4, 5),
    pid: 6,
    hostname: 'container',
    msg: '照片库扫描完成',
    added: 3,
    errors: 0,
    seconds: '4.2',
  }));
  assert.match(line, /INFO\s+照片库扫描完成/);
  assert.match(line, /added=3/);
  assert.match(line, /seconds=4\.2/);
  assert.ok(!line.includes('hostname'));
  assert.ok(!line.includes('"level"'));
});

test('formatLogLine surfaces error reasons and keeps non-JSON output intact', () => {
  const withError = formatLogLine(JSON.stringify({
    level: 40,
    time: Date.now(),
    msg: '动态照片转码失败',
    err: { message: 'ffmpeg exited with code 1', stack: 'Error: boom\n    at a\n    at b' },
  }));
  assert.match(withError, /WARN/);
  assert.match(withError, /原因：ffmpeg exited with code 1/);
  assert.equal(formatLogLine('plain text line'), 'plain text line');
  assert.equal(formatLogLine('   '), '');
});

test('createPrettyStream writes formatted lines and skips empty records', () => {
  let output = '';
  const stream = createPrettyStream((text) => { output += text; });
  stream.write(JSON.stringify({ level: 30, time: Date.now(), msg: 'Frameo 启动完成' }));
  stream.write('   ');
  assert.match(output, /Frameo 启动完成\n$/);
  assert.equal(output.split('\n').length, 2);
});
