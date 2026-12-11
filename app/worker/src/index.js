import { TILES } from '../../src/engine/board.js';
import { apply, createGame } from '../../src/engine/game.js';
import { settle } from '../../src/engine/game.js';

const ROOM_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const ROOM_ID = /^[a-f0-9]{24}$/i;
const TOKEN = /^[a-f0-9]{48}$/i;
const MAX_BODY_BYTES = 4096;
const AGENT_LEVELS = new Set(['amateur', 'intermediate', 'professional']);

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });

function randomHex(bytes) {
  const data = new Uint8Array(bytes);
  crypto.getRandomValues(data);
  return [...data].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function readBody(request) {
  const length = Number(request.headers.get('content-length') || 0);
  if (length > MAX_BODY_BYTES) throw new Error('request body too large');
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) throw new Error('request body too large');
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new Error('invalid JSON');
  }
}

function cleanName(value) {
  const name = String(value ?? '').trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 12);
  return name || 'Player';
}

function agentAction(state, player) {
  if (!state.pendingBuy) return 'roll';
  const tile = TILES[state.pendingBuy.tileId];
  const remaining = player.balance - tile.price;
  if (player.skillLevel === 'amateur') return 'buy';
  if (player.skillLevel === 'intermediate') return remaining >= 200 ? 'buy' : 'skip';
  const yieldRatio = tile.rent / tile.price;
  return remaining >= 100 && (yieldRatio >= 0.24 || remaining >= 350) ? 'buy' : 'skip';
}

async function runAgents(room) {
  for (let count = 0; count < 12 && room.state.status === 'active'; count += 1) {
    const playerId = room.state.pendingBuy?.playerId ?? room.state.players[room.state.turn]?.id;
    const player = room.state.players.find((seat) => seat.id === playerId);
    if (!player || player.kind !== 'agent') return;
    const action = { type: agentAction(room.state, player), playerId };
    room.state = await apply(room.state, action, room.seed);
    room.actions.push(action);
  }
}

function publicView(room) {
  const state = room.state;
  const result = state.status === 'settled' ? settle(state) : null;
  return {
    id: room.id,
    capacity: room.capacity,
    status: state.status,
    round: state.round,
    maxRounds: 24,
    turn: state.turn,
    pot: state.pot,
    players: state.players.map(({ id, name, kind, skillLevel, balance, pos, jailed, out, staked }) => ({
      id, name, kind, skillLevel, balance, pos, jailed, out, staked,
    })),
    owners: state.owners,
    pendingBuy: state.pendingBuy,
    diceIndex: state.diceIndex,
    log: state.log.slice(-100),
    commitment: state.seedCommitment,
    seed: state.status === 'settled' ? room.seed : null,
    result,
    expiresAt: room.expiresAt,
  };
}

function tokenFor(room, token) {
  if (!TOKEN.test(String(token ?? ''))) return null;
  return Object.entries(room.tokens).find(([, saved]) => saved === token)?.[0] ?? null;
}

export class GameRoom {
  constructor(state, _env) {
    this.state = state;
    this.queue = Promise.resolve();
  }

  serialize(operation) {
    const current = this.queue.then(operation, operation);
    this.queue = current.then(() => undefined, () => undefined);
    return current;
  }

  async load() {
    return this.state.storage.get('room');
  }

  async save(room, refreshExpiry = true) {
    if (refreshExpiry) {
      room.expiresAt = Date.now() + ROOM_TTL_MS;
      await this.state.storage.setAlarm(room.expiresAt);
    }
    await this.state.storage.put('room', room);
  }

  broadcast(room) {
    const message = JSON.stringify({ type: 'snapshot', room: publicView(room) });
    for (const socket of this.state.getWebSockets?.() ?? []) {
      try {
        socket.send(message);
      } catch {
        // A disconnected client is removed by the runtime; it can reconnect from storage.
      }
    }
  }

  async fetch(request) {
    return this.serialize(async () => {
      const url = new URL(request.url);
      if (url.pathname === '/internal/create' && request.method === 'POST') {
        if (await this.load()) return json({ error: 'room already exists' }, 409);
        const body = await readBody(request);
        const mode = body.mode === 'solo' ? 'solo' : 'remote';
        const agentCount = mode === 'solo' ? Math.max(1, Math.min(3, Number(body.agentCount) || 1)) : 0;
        const capacity = mode === 'solo' ? agentCount + 1 : Math.max(2, Math.min(4, Number(body.players) || 2));
        const id = String(body.id ?? '');
        if (!ROOM_ID.test(id)) return json({ error: 'invalid room id' }, 400);
        const seed = randomHex(16);
        const skillLevel = AGENT_LEVELS.has(body.skillLevel) ? body.skillLevel : 'amateur';
        const players = Array.from({ length: capacity }, (_, index) => index === 0
          ? { id: 'p1', name: cleanName(body.name), kind: 'human' }
          : mode === 'solo'
            ? { id: `p${index + 1}`, name: `Agent ${index}`, kind: 'agent', skillLevel }
            : { id: `p${index + 1}`, kind: 'human' });
        const state = await createGame({ seed, players });
        const firstToken = randomHex(24);
        const actions = [];
        let initialized = state;
        const initialSeats = mode === 'solo' ? players : players.slice(0, 1);
        for (const player of initialSeats) {
          const action = { type: 'join', playerId: player.id };
          initialized = await apply(initialized, action, seed);
          actions.push(action);
        }
        const room = {
          id,
          capacity,
          seed,
          state: initialized,
          tokens: { p1: firstToken },
          actions,
          expiresAt: Date.now() + ROOM_TTL_MS,
        };
        await this.save(room);
        return json({ room: publicView(room), playerId: 'p1', token: firstToken }, 201);
      }

      const match = url.pathname.match(/^\/api\/rooms\/([a-f0-9]{24})(?:\/(join|action|socket))?$/i);
      if (!match) return json({ error: 'unknown route' }, 404);
      const [, id, endpoint] = match;
      const room = await this.load();
      if (!room || room.id !== id) return json({ error: 'room not found' }, 404);

      if (!endpoint && request.method === 'GET') return json({ room: publicView(room) });

      if (endpoint === 'join' && request.method === 'POST') {
        if (room.state.status !== 'lobby') return json({ error: 'this table has already started' }, 409);
        const player = room.state.players.find((seat) => !seat.staked);
        if (!player) return json({ error: 'the table is full' }, 409);
        const body = await readBody(request);
        player.name = cleanName(body.name);
        const token = randomHex(24);
        const action = { type: 'join', playerId: player.id };
        try {
          room.state = await apply(room.state, action, room.seed);
        } catch (error) {
          return json({ error: error.message }, 409);
        }
        room.tokens[player.id] = token;
        room.actions.push(action);
        await this.save(room);
        this.broadcast(room);
        return json({ room: publicView(room), playerId: player.id, token }, 201);
      }

      if (endpoint === 'action' && request.method === 'POST') {
        const bearer = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
        const playerId = tokenFor(room, bearer);
        if (!playerId) return json({ error: 'seat authorization required' }, 401);
        const body = await readBody(request);
        const action = { type: String(body.type ?? ''), playerId };
        const expectedId = room.state.pendingBuy?.playerId ?? room.state.players[room.state.turn]?.id;
        if (playerId !== expectedId) return json({ error: 'it is not your turn' }, 409);
        try {
          room.state = await apply(room.state, action, room.seed);
        } catch (error) {
          return json({ error: error.message }, 409);
        }
        room.actions.push(action);
        await runAgents(room);
        await this.save(room);
        this.broadcast(room);
        return json({ room: publicView(room) });
      }

      if (endpoint === 'socket' && request.method === 'GET') {
        if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
          return json({ error: 'websocket upgrade required' }, 426);
        }
        const offered = (request.headers.get('sec-websocket-protocol') || '')
          .split(',').map((part) => part.trim()).filter(Boolean);
        const seatProtocol = offered.find((part) => part.startsWith('seat.'));
        const candidate = seatProtocol?.slice(5) ?? '';
        const playerId = tokenFor(room, candidate);
        const responseHeaders = new Headers();
        if (playerId && seatProtocol) responseHeaders.set('sec-websocket-protocol', seatProtocol);
        const pair = new WebSocketPair();
        const [client, server] = Object.values(pair);
        this.state.acceptWebSocket(server);
        server.serializeAttachment({ playerId: playerId ?? null });
        server.send(JSON.stringify({ type: 'snapshot', room: publicView(room) }));
        return new Response(null, { status: 101, webSocket: client, headers: responseHeaders });
      }

      return json({ error: 'method not allowed' }, 405);
    });
  }

  async webSocketMessage(socket, _message) {
    const attachment = socket.deserializeAttachment?.() ?? { playerId: null };
    socket.send(JSON.stringify({ type: 'info', message: attachment.playerId
      ? 'Use the action endpoint to submit a move.'
      : 'This connection is read-only.' }));
  }

  webSocketClose(socket, code, reason) {
    try {
      if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) socket.close(code, reason);
      else socket.close();
    } catch {
      // The connection may already be closed.
    }
  }

  async alarm() {
    return this.serialize(async () => {
      const room = await this.load();
      if (!room) return;
      if (room.expiresAt <= Date.now()) {
        await this.state.storage.delete('room');
        await this.state.storage.deleteAlarm();
        for (const socket of this.state.getWebSockets?.() ?? []) {
          try { socket.close(1000, 'room expired'); } catch { /* already closed */ }
        }
      } else {
        await this.state.storage.setAlarm(room.expiresAt);
      }
    });
  }
}

function originAllowed(origin, env) {
  if (!origin) return true;
  if (env.FRONTEND_ORIGIN && origin === env.FRONTEND_ORIGIN) return true;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname);
  } catch {
    return false;
  }
}

function cors(response, origin) {
  if (!origin || response.status === 101) return response;
  const headers = new Headers(response.headers);
  headers.set('access-control-allow-origin', origin);
  headers.set('access-control-allow-methods', 'GET, POST, OPTIONS');
  headers.set('access-control-allow-headers', 'Content-Type, Authorization');
  headers.set('access-control-max-age', '600');
  headers.append('vary', 'Origin');
  return new Response(response.body, { status: response.status, headers });
}

function errorResponse(message, status = 400, origin = '') {
  return cors(json({ error: message }, status), origin);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('origin') || '';
    if (!originAllowed(origin, env)) return errorResponse('origin not allowed', 403);
    if (request.method === 'OPTIONS') {
      return cors(new Response(null, { status: 204 }), origin);
    }
    if (url.pathname === '/api/board' && request.method === 'GET') {
      return cors(json({ tiles: TILES }), origin);
    }
    if (url.pathname === '/health' && request.method === 'GET') {
      return cors(json({ ok: true }), origin);
    }

    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      try {
        const body = await readBody(request);
        const mode = body.mode === 'solo' ? 'solo' : 'remote';
        const players = Math.max(2, Math.min(4, Number(body.players) || 2));
        const id = randomHex(12);
        const stub = env.ROOMS.get(env.ROOMS.idFromName(id));
        const internal = new Request('https://room.internal/internal/create', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id, players, mode, agentCount: body.agentCount, skillLevel: body.skillLevel, name: body.name }),
        });
        return cors(await stub.fetch(internal), origin);
      } catch (error) {
        return errorResponse(error.message, 400, origin);
      }
    }

    const match = url.pathname.match(/^\/api\/rooms\/([a-f0-9]{24})(?:\/(join|action|socket))?$/i);
    if (match) {
      const [, id] = match;
      const stub = env.ROOMS.get(env.ROOMS.idFromName(id));
      try {
        const response = await stub.fetch(request);
        return cors(response, origin);
      } catch (error) {
        return errorResponse(error.message || 'room request failed', 500, origin);
      }
    }
    return errorResponse('not found', 404, origin);
  },
};
