// Deterministic game rules shared by the browser and the authoritative room object.

import { BOARD_SIZE, TILES } from './board.js';
import { rollDice, seedCommitment } from './dice.js';

export const START_BALANCE = 1000;
export const STAKE = 200;
export const MAX_ROUNDS = 24;

export async function createGame({ seed, players }) {
  if (!Array.isArray(players) || players.length < 2 || players.length > 4) {
    throw new Error('a game needs two to four seats');
  }
  const seats = players.map((entry, index) => {
    const player = typeof entry === 'object' ? entry : { id: entry };
    return {
      id: String(player.id ?? `p${index + 1}`),
      name: String(player.name ?? ''),
      kind: player.kind === 'agent' ? 'agent' : 'human',
      skillLevel: player.kind === 'agent' ? String(player.skillLevel ?? 'amateur') : null,
      balance: START_BALANCE,
      pos: 0,
      jailed: false,
      out: false,
      staked: false,
    };
  });
  return {
    seedCommitment: await seedCommitment(seed),
    players: seats,
    owners: {},
    pot: 0,
    turn: 0,
    round: 1,
    diceIndex: 0,
    pendingBuy: null,
    status: 'lobby',
    log: [],
  };
}

export async function apply(state, action, seed) {
  const next = structuredClone(state);
  switch (action.type) {
    case 'join':
      return applyJoin(next, action);
    case 'roll':
      return applyRoll(next, action, seed);
    case 'buy':
      return applyBuy(next, action);
    case 'skip':
      return applySkip(next, action);
    default:
      throw new Error(`unknown action: ${action.type}`);
  }
}

function applyJoin(state, action) {
  if (state.status !== 'lobby') throw new Error('joining is closed');
  const player = state.players.find((p) => p.id === action.playerId);
  if (!player) throw new Error('unknown player');
  if (player.staked) throw new Error('already joined');
  player.balance -= STAKE;
  player.staked = true;
  state.pot += STAKE;
  state.log.push({ type: 'join', playerId: player.id });
  if (state.players.every((p) => p.staked)) state.status = 'active';
  return state;
}

async function applyRoll(state, action, seed) {
  if (state.status !== 'active') throw new Error('game is not active');
  if (state.pendingBuy) throw new Error('a purchase decision is pending');
  const player = state.players[state.turn];
  if (action.playerId !== player.id) throw new Error('not your turn');

  if (player.jailed) {
    player.jailed = false;
    state.log.push({ type: 'held', playerId: player.id });
    advance(state);
    checkEnd(state);
    return state;
  }

  const [a, b] = await rollDice(seed, state.diceIndex);
  state.diceIndex += 1;
  player.pos = (player.pos + a + b) % BOARD_SIZE;
  const tile = TILES[player.pos];
  state.log.push({ type: 'roll', playerId: player.id, dice: [a, b], pos: player.pos, tile: tile.id });

  if (tile.kind === 'property') {
    const owner = state.owners[tile.id];
    if (!owner) {
      if (player.balance >= tile.price) state.pendingBuy = { playerId: player.id, tileId: tile.id };
    } else if (owner !== player.id) {
      const holder = state.players.find((p) => p.id === owner);
      if (holder && !holder.out) {
        if (player.balance < tile.rent) {
          eliminate(state, player);
        } else {
          player.balance -= tile.rent;
          holder.balance += tile.rent;
        }
      }
    }
  } else if (tile.kind === 'tax') {
    if (player.balance < tile.amount) {
      eliminate(state, player);
    } else {
      player.balance -= tile.amount;
      state.pot += tile.amount;
    }
  } else if (tile.kind === 'jail') {
    player.jailed = true;
  }

  if (!state.pendingBuy) advance(state);
  checkEnd(state);
  return state;
}

function applyBuy(state, action) {
  const pending = state.pendingBuy;
  if (!pending) throw new Error('nothing to buy');
  if (action.playerId !== pending.playerId) throw new Error('not your purchase decision');
  const player = state.players.find((p) => p.id === pending.playerId);
  const tile = TILES[pending.tileId];
  if (player.balance < tile.price) throw new Error('insufficient balance');
  player.balance -= tile.price;
  state.pot += tile.price;
  state.owners[tile.id] = player.id;
  state.pendingBuy = null;
  state.log.push({ type: 'buy', playerId: player.id, tileId: tile.id, price: tile.price });
  advance(state);
  checkEnd(state);
  return state;
}

function applySkip(state, action) {
  if (!state.pendingBuy) throw new Error('nothing to skip');
  if (action.playerId !== state.pendingBuy.playerId) throw new Error('not your purchase decision');
  state.pendingBuy = null;
  state.log.push({ type: 'skip', playerId: action.playerId });
  advance(state);
  checkEnd(state);
  return state;
}

function eliminate(state, player) {
  player.out = true;
  state.pot += player.balance;
  player.balance = 0;
  for (const [tileId, owner] of Object.entries(state.owners)) {
    if (owner === player.id) delete state.owners[tileId];
  }
  state.log.push({ type: 'eliminate', playerId: player.id });
}

function advance(state) {
  const n = state.players.length;
  for (let step = 1; step <= n; step += 1) {
    const idx = (state.turn + step) % n;
    if (!state.players[idx].out) {
      if (idx <= state.turn) state.round += 1;
      state.turn = idx;
      return;
    }
  }
}

function checkEnd(state) {
  const alive = state.players.filter((p) => !p.out).length;
  if (alive <= 1 || state.round > MAX_ROUNDS) {
    state.status = 'settled';
    state.pendingBuy = null;
  }
}

/** A score result only: credits are not money and no payment is sent. */
export function settle(state) {
  const balances = state.players.map((p) => p.balance);
  let winnerIdx = 0;
  for (let i = 1; i < balances.length; i += 1) {
    if (balances[i] > balances[winnerIdx]) winnerIdx = i;
  }
  const payouts = balances.map(() => 0);
  payouts[winnerIdx] = state.pot;
  return { pot: state.pot, balances, payouts, winnerIdx };
}

/** Replay from the revealed seed and event log. */
export async function replay(seed, playerIds, actions) {
  let state = await createGame({ seed, players: playerIds });
  for (const action of actions) state = await apply(state, action, seed);
  return state;
}
