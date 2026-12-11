import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relativePath) => readFile(path.join(root, relativePath), 'utf8');

test('public gameplay views use the accessible 2D board without a Three.js/WebGL path', async () => {
  const [play, watch] = await Promise.all([
    read('public/js/views/play.js'),
    read('public/js/views/watch.js'),
  ]);

  for (const source of [play, watch]) {
    assert.match(source, /renderBoard\(/);
    assert.match(source, /data-board/);
    assert.doesNotMatch(source, /mountThreeBoard|three-board|WebGLRenderer|webglcontext/i);
    assert.doesNotMatch(source, /data-world-board|data-board-mode|board-wrap-3d|world-controls/);
  }
});

test('production build strips the legacy board module and does not copy Three.js vendor files', async () => {
  const build = await read('scripts/build.mjs');
  assert.match(build, /rm\(path\.join\(output, 'js', 'three-board\.js'\)/);
  assert.doesNotMatch(build, /three\.module\.js|three\.core\.js|node_modules[\\/]three[\\/]build/);
});
