import test from 'node:test';
import assert from 'node:assert/strict';

import worker, { GameRoom } from '../worker/src/index.js';
import { seedCommitment } from '../src/engine/dice.js';

class MemoryStorage {
  constructor() { this.values = new Map(); this.alarmAt = null; }
  async get(key) { return structuredClone(this.values.get(key)); }
  async put(key, value) { this.values.set(key, structuredClone(value)); }
  async delete(key) { return this.values.delete(key); }
  async setAlarm(at) { this.alarmAt = at; }
  async deleteAlarm() { this.alarmAt = null; }
}

class RoomNamespace {
  constructor() { this.instances = new Map(); this.states = new Map(); }
  idFromName(name) { return { name }; }
  get(id) {
    if (!this.instances.has(id.name)) {
      const state = {
        storage: new MemoryStorage(),
        sockets: [],
        getWebSockets() { return this.sockets; },
        acceptWebSocket(socket) { this.sockets.push(socket); },
      };
      this.states.set(id.name, state);
      this.instances.set(id.name, new GameRoom(state, {}));
    }
    const room = this.instances.get(id.name);
    return { fetch: (request) => room.fetch(request) };
  }
}

const rooms = new RoomNamespace();
const origin = 'https://game.pages.dev';
const env = { ROOMS: rooms, FRONTEND_ORIGIN: origin };

async function call(path, { method = 'GET', body, token, headers = {}, requestOrigin = origin } = {}) {
  const requestHeaders = new Headers(headers);
  if (requestOrigin) requestHeaders.set('origin', requestOrigin);
  if (body !== undefined) requestHeaders.set('content-type', 'application/json');
  if (token) requestHeaders.set('authorization', `Bearer ${token}`);
  const request = new Request(`https://api.workers.dev${path}`, {
    method,
    headers: requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const response = await worker.fetch(request, env, {});
  return { response, body: response.status === 204 ? null : await response.json() };
}

async function createAndJoin() {
  const created = await call('/api/rooms', { method: 'POST', body: { players: 2, name: 'Host' } });
  assert.equal(created.response.status, 201);
  const id = created.body.room.id;
  const joined = await call(`/api/rooms/${id}/join`, { method: 'POST', body: { name: 'Guest' } });
  assert.equal(joined.response.status, 201);
  return { id, host: created.body, guest: joined.body };
}

test('serves the board, applies same-origin policy and handles preflight', async () => {
  const board = await call('/api/board');
  assert.equal(board.response.status, 200);
  assert.equal(board.body.tiles.length, 16);
  assert.equal(board.response.headers.get('access-control-allow-origin'), origin);

  const denied = await call('/api/board', { requestOrigin: 'https://not-allowed.example' });
  assert.equal(denied.response.status, 403);

  const preflight = await call('/api/rooms', { method: 'OPTIONS' });
  assert.equal(preflight.response.status, 204);
  assert.match(preflight.response.headers.get('access-control-allow-headers'), /Authorization/);
});

test('creates an invitation, joins remote seats and persists the room snapshot', async () => {
  const { id, host, guest } = await createAndJoin();
  assert.match(id, /^[a-f0-9]{24}$/);
  assert.equal(host.room.status, 'lobby');
  assert.equal(host.room.players[0].name, 'Host');
  assert.equal(guest.room.status, 'active');
  assert.equal(guest.room.pot, 400);
  assert.equal(guest.room.players[1].name, 'Guest');

  const snapshot = await call(`/api/rooms/${id}`);
  assert.equal(snapshot.response.status, 200);
  assert.deepEqual(snapshot.body.room, guest.room);
  assert.equal('tokens' in snapshot.body.room, false);
});

test('creates solo agent seats at the chosen level and runs agents on the server', async () => {
  const created = await call('/api/rooms', {
    method: 'POST',
    body: { mode: 'solo', agentCount: 2, skillLevel: 'professional', name: 'Solo' },
  });
  assert.equal(created.response.status, 201);
  const { token, room } = created.body;
  const id = room.id;
  assert.equal(room.capacity, 3);
  assert.equal(room.status, 'active');
  assert.deepEqual(room.players.map(({ kind, skillLevel, staked }) => ({ kind, skillLevel, staked })), [
    { kind: 'human', skillLevel: null, staked: true },
    { kind: 'agent', skillLevel: 'professional', staked: true },
    { kind: 'agent', skillLevel: 'professional', staked: true },
  ]);
  assert.equal('tokens' in room, false);

  let moved = await call(`/api/rooms/${id}/action`, { method: 'POST', body: { type: 'roll' }, token });
  assert.equal(moved.response.status, 200, moved.body?.error);
  if (moved.body.room.pendingBuy?.playerId === 'p1') {
    moved = await call(`/api/rooms/${id}/action`, { method: 'POST', body: { type: 'buy' }, token });
  }
  assert.equal(moved.response.status, 200, moved.body?.error);
  assert.equal(moved.body.room.players[moved.body.room.turn].id, 'p1');
  const agentActions = moved.body.room.log.filter((entry) => ['roll', 'held', 'buy', 'skip'].includes(entry.type));
  assert.ok(['p2', 'p3'].every((playerId) => agentActions.some((entry) => entry.playerId === playerId)));
});

test('rejects missing credentials, wrong-turn actions and actions after settlement', async () => {
  const { id, host, guest } = await createAndJoin();
  const anonymous = await call(`/api/rooms/${id}/action`, { method: 'POST', body: { type: 'roll' } });
  assert.equal(anonymous.response.status, 401);
  const outOfTurn = await call(`/api/rooms/${id}/action`, { method: 'POST', body: { type: 'roll' }, token: guest.token });
  assert.equal(outOfTurn.response.status, 409);
  assert.match(outOfTurn.body.error, /not your turn/);
  const moved = await call(`/api/rooms/${id}/action`, { method: 'POST', body: { type: 'roll' }, token: host.token });
  assert.equal(moved.response.status, 200);
  assert.equal(moved.body.room.diceIndex, 1);

  let current = moved.body.room;
  const tokens = { p1: host.token, p2: guest.token };
  for (let i = 0; i < 400 && current.status !== 'settled'; i += 1) {
    const playerId = current.pendingBuy?.playerId ?? current.players[current.turn].id;
    const action = current.pendingBuy ? 'buy' : 'roll';
    const result = await call(`/api/rooms/${id}/action`, { method: 'POST', body: { type: action }, token: tokens[playerId] });
    assert.equal(result.response.status, 200, result.body?.error);
    current = result.body.room;
  }
  assert.equal(current.status, 'settled');
  assert.equal(typeof current.seed, 'string');
  assert.equal(current.commitment, await seedCommitment(current.seed));
  assert.equal(current.result.payouts[current.result.winnerIdx], current.pot);

  const tooLate = await call(`/api/rooms/${id}/action`, { method: 'POST', body: { type: 'roll' }, token: host.token });
  assert.equal(tooLate.response.status, 409);
});

test('broadcasts snapshots and expires inactive rooms', async () => {
  const created = await call('/api/rooms', { method: 'POST', body: { players: 2, name: 'Host' } });
  const id = created.body.room.id;
  const state = rooms.states.get(id);
  const sent = [];
  state.sockets.push({ send: (message) => sent.push(JSON.parse(message)) });
  const joined = await call(`/api/rooms/${id}/join`, { method: 'POST', body: { name: 'Guest' } });
  assert.ok(sent.some((message) => message.type === 'snapshot' && message.room.status === 'active'));

  const instance = rooms.instances.get(id);
  const room = await state.storage.get('room');
  room.expiresAt = Date.now() - 1;
  await state.storage.put('room', room);
  await instance.alarm();
  const missing = await call(`/api/rooms/${id}`);
  assert.equal(missing.response.status, 404);
  assert.equal(typeof joined.body.token, 'string');
});
