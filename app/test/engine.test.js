import test from 'node:test';
import assert from 'node:assert/strict';

import { BOARD_SIZE, TILES } from '../src/engine/board.js';
import { rollDice, seedCommitment } from '../src/engine/dice.js';
import { MAX_ROUNDS, STAKE, START_BALANCE, apply, createGame, replay, settle } from '../src/engine/game.js';
import { verifyDiceLog } from '../src/engine/verify.js';

const IDS = ['p1', 'p2', 'p3', 'p4'];

async function playOut(seed, ids) {
  let state = await createGame({ seed, players: ids });
  const actions = [];
  const step = async (action) => {
    state = await apply(state, action, seed);
    actions.push(action);
    const total = state.players.reduce((sum, p) => sum + p.balance, 0) + state.pot;
    assert.equal(total, ids.length * START_BALANCE, `conservation broken after ${action.type}`);
  };
  for (const id of ids) await step({ type: 'join', playerId: id });
  let guard = 0;
  while (state.status !== 'settled' && guard < 1000) {
    const playerId = state.pendingBuy?.playerId ?? state.players[state.turn].id;
    await step({ type: state.pendingBuy ? 'buy' : 'roll', playerId });
    guard += 1;
  }
  assert.equal(state.status, 'settled', 'game never settled');
  return { state, actions };
}

test('board is a 16-tile ring with nine properties', () => {
  assert.equal(BOARD_SIZE, 16);
  assert.equal(TILES.length, 16);
  assert.equal(TILES.filter((t) => t.kind === 'property').length, 9);
  assert.deepEqual(TILES.map((t) => t.id), [...Array(16).keys()]);
});

test('Web Crypto dice are deterministic, in range, and unbiased enough to matter', async () => {
  const seed = 'seed-abc';
  assert.deepEqual(await rollDice(seed, 0), await rollDice(seed, 0));
  assert.notDeepEqual(await rollDice(seed, 0), await rollDice('seed-xyz', 0));
  const counts = new Array(6).fill(0);
  for (let i = 0; i < 1000; i += 1) {
    for (const die of await rollDice(seed, i)) {
      assert.ok(die >= 1 && die <= 6, `die out of range: ${die}`);
      counts[die - 1] += 1;
    }
  }
  for (const count of counts) assert.ok(Math.abs(count - 333.33) < 70, `distribution skewed: ${counts.join(',')}`);
});

test('seed commitment is stable and does not reveal the seed', async () => {
  const seed = 'a-very-secret-seed';
  assert.equal(await seedCommitment(seed), await seedCommitment(seed));
  assert.equal((await seedCommitment(seed)).length, 64);
  assert.ok(!(await seedCommitment(seed)).includes(seed));
});

test('post-match verification checks the committed seed and every recorded roll', async () => {
  const seed = 'verify-seed';
  const { state } = await playOut(seed, ['p1', 'p2']);
  const valid = await verifyDiceLog(seed, state.seedCommitment, state.log);
  assert.equal(valid.valid, true);
  assert.ok(valid.rollCount > 0);
  const altered = structuredClone(state.log);
  const firstRoll = altered.find((entry) => entry.type === 'roll');
  firstRoll.dice = [1, 1];
  const invalid = await verifyDiceLog(seed, state.seedCommitment, altered);
  assert.equal(invalid.sequenceMatches, false);
  assert.equal(invalid.valid, false);
});

test('lobby stays open until all seats join and buy-ins enter the pot', async () => {
  let state = await createGame({ seed: 's1', players: IDS });
  assert.equal(state.status, 'lobby');
  for (const id of IDS) state = await apply(state, { type: 'join', playerId: id }, 's1');
  assert.equal(state.pot, IDS.length * STAKE);
  assert.equal(state.status, 'active');
});

test('a full game settles and conserves credits', async () => {
  const { state } = await playOut('seed-four', IDS);
  assert.ok(state.round <= MAX_ROUNDS + 1);
  assert.equal(state.pendingBuy, null);
});

test('replay from the revealed seed reproduces the identical game', async () => {
  const seed = 'seed-replay';
  const { state, actions } = await playOut(seed, IDS);
  const again = await replay(seed, IDS, actions);
  assert.deepEqual(again, state);
  assert.deepEqual(settle(again), settle(state));
});

test('a different seed produces a different game', async () => {
  const a = (await playOut('seed-one', IDS)).state;
  const b = (await playOut('seed-two', IDS)).state;
  assert.notDeepEqual(settle(a).balances, settle(b).balances);
});

test('score result sums to the pot and names the highest-balance seat', async () => {
  const { state } = await playOut('seed-settle', IDS);
  const result = settle(state);
  assert.equal(result.payouts.reduce((a, b) => a + b, 0), result.pot);
  assert.equal(result.balances[result.winnerIdx], Math.max(...result.balances));
  assert.equal(result.payouts[result.winnerIdx], result.pot);
});

test('engine rejects actions from the wrong player and illegal transitions', async () => {
  let state = await createGame({ seed: 's2', players: ['a', 'b'] });
  await assert.rejects(apply(state, { type: 'roll', playerId: 'a' }, 's2'), /not active/);
  await assert.rejects(apply(state, { type: 'join', playerId: 'zz' }, 's2'), /unknown player/);
  await assert.rejects(apply(state, { type: 'buy', playerId: 'a' }, 's2'), /nothing to buy/);
  state = await apply(state, { type: 'join', playerId: 'a' }, 's2');
  state = await apply(state, { type: 'join', playerId: 'b' }, 's2');
  await assert.rejects(apply(state, { type: 'roll', playerId: 'b' }, 's2'), /not your turn/);
});
