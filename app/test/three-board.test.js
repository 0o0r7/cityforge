import test from 'node:test';
import assert from 'node:assert/strict';
import { tileWorldPosition } from '../public/js/three-board.js';

test('3D board coordinates preserve the sixteen-cell perimeter and its loop order', () => {
  const positions = Array.from({ length: 16 }, (_, index) => tileWorldPosition(index));
  assert.deepEqual(positions[0], { x: -3, z: 3 });
  assert.deepEqual(positions[4], { x: 3, z: 3 });
  assert.deepEqual(positions[8], { x: 3, z: -3 });
  assert.deepEqual(positions[12], { x: -3, z: -3 });
  assert.equal(new Set(positions.map(({ x, z }) => `${x},${z}`)).size, 16);
  for (let index = 0; index < positions.length; index += 1) {
    const current = positions[index];
    const next = positions[(index + 1) % positions.length];
    assert.equal(Math.abs(next.x - current.x) + Math.abs(next.z - current.z), 1.5);
  }
});

test('3D coordinate mapper rejects indexes outside the canonical tile set', () => {
  assert.throws(() => tileWorldPosition(-1), RangeError);
  assert.throws(() => tileWorldPosition(16), RangeError);
  assert.throws(() => tileWorldPosition(1.5), RangeError);
});


test('Three.js scene graph maps room snapshots into pawns, ownership, pending deeds and dice', async () => {
  const THREE = await import('three');
  const { ThreeBoard } = await import('../public/js/three-board.js');
  const { TILES } = await import('../src/engine/board.js');
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;
  const canvasContext = new Proxy({}, { get: (_target, key) => typeof key === 'string' ? (() => {}) : undefined, set: () => true });
  globalThis.window = {
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: false }),
    addEventListener() {},
    removeEventListener() {},
  };
  globalThis.document = {
    hidden: false,
    addEventListener() {},
    removeEventListener() {},
    createElement: () => ({ width: 0, height: 0, getContext: () => canvasContext }),
  };

  let disposed = false;
  let contextLostCalls = 0;
  let contextRestoredCalls = 0;
  const canvasListeners = new Map();
  const rendererCanvas = {
    setAttribute() {},
    remove() {},
    addEventListener(type, listener) { canvasListeners.set(type, listener); },
    removeEventListener(type) { canvasListeners.delete(type); },
  };
  class RendererStub {
    constructor() { this.domElement = rendererCanvas; this.renderCount = 0; }
    setPixelRatio() {}
    setSize() {}
    setAnimationLoop(callback) { this.animationLoop = callback; }
    render() { this.renderCount += 1; }
    dispose() { disposed = true; }
  }
  const root = {
    clientWidth: 480,
    clientHeight: 480,
    replaceChildren() {},
    addEventListener() {},
    removeEventListener() {},
  };

  try {
    const visual = new ThreeBoard({ ...THREE, WebGLRenderer: RendererStub }, root, TILES, {
      onContextLost: () => { contextLostCalls += 1; },
      onContextRestored: () => { contextRestoredCalls += 1; },
    });
    visual.update({
      status: 'active',
      turn: 0,
      pot: 400,
      players: [
        { id: 'p1', name: 'Ada', pos: 4, balance: 300, out: false },
        { id: 'p2', name: 'Boro', pos: 10, balance: 400, out: false },
      ],
      owners: { 1: 'p1' },
      pendingBuy: { playerId: 'p1', tileId: 2 },
    }, [3, 5]);
    assert.equal(visual.tileGroups.length, 16);
    assert.equal(visual.pawns.size, 2);
    assert.equal(visual.ownerRings.get(1).visible, true);
    assert.equal(visual.pendingRings.get(2).visible, true);
    assert.equal(visual.diceGroup.visible, true);
    const rendersBeforeLoss = visual.renderer.renderCount;
    const lossEvent = { prevented: false, preventDefault() { this.prevented = true; } };
    canvasListeners.get('webglcontextlost')(lossEvent);
    assert.equal(lossEvent.prevented, true);
    assert.equal(visual.contextLost, true);
    assert.equal(visual.renderer.animationLoop, null);
    assert.equal(contextLostCalls, 1);
    visual.rotate(1);
    assert.equal(visual.renderer.renderCount, rendersBeforeLoss);

    canvasListeners.get('webglcontextrestored')();
    assert.equal(visual.contextLost, false);
    assert.equal(typeof visual.renderer.animationLoop, 'function');
    assert.equal(contextRestoredCalls, 1);
    assert.ok(visual.renderer.renderCount > rendersBeforeLoss);
    visual.dispose();
    assert.equal(disposed, true);
    assert.equal(canvasListeners.size, 0);
  } finally {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});
