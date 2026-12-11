// Play: remote room lobby and authoritative multiplayer table.

import { api, post, roomSocket } from '../api.js';
import { renderBoard } from '../board.js';
import { mountThreeBoard } from '../three-board.js';
import { verifyDiceLog } from '../../../src/engine/verify.js';
import { sfx } from '../sound.js';
import { esc, money, seatColor, toast } from '../ui.js';

const LAST_ROOM_KEY = 'ff.lastRoom';
const NAME_KEY = 'ff.playerName';
let room = null;
let roomId = null;
let identity = null;
let lastDice = null;
let connection = 'offline';

function identityKey(id) { return `ff.seat.${id}`; }

function playerLabel(player, index = 0) {
  if (!player) return `Seat ${index + 1}`;
  if (player.kind === 'agent') {
    const level = String(player.skillLevel || 'amateur');
    return `${player.name || 'Agent'} · ${level[0].toUpperCase()}${level.slice(1)}`;
  }
  return player.name || `Seat ${index + 1}`;
}

function loadIdentity(id) {
  try {
    const saved = JSON.parse(localStorage.getItem(identityKey(id)) || 'null');
    return saved && typeof saved.token === 'string' && typeof saved.playerId === 'string' ? saved : null;
  } catch {
    return null;
  }
}

function rememberIdentity(id, value) {
  identity = { playerId: value.playerId, token: value.token };
  localStorage.setItem(identityKey(id), JSON.stringify(identity));
  localStorage.setItem(LAST_ROOM_KEY, id);
  if (room?.players?.[Number(value.playerId.slice(1)) - 1]?.name) {
    localStorage.setItem(NAME_KEY, room.players[Number(value.playerId.slice(1)) - 1].name);
  }
}

function cleanRoomId(raw) {
  const match = String(raw ?? '').match(/[a-f0-9]{24}/i);
  return match ? match[0].toLowerCase() : '';
}

function inviteUrl(id) {
  return `${location.origin}${location.pathname}#/play?room=${encodeURIComponent(id)}`;
}

async function copyInvite(id) {
  try {
    await navigator.clipboard.writeText(inviteUrl(id));
    toast('Invite link copied');
  } catch {
    toast('Could not copy the link. Copy the room code instead.', 'bad');
  }
}

export async function playView(ctx) {
  const params = new URLSearchParams(ctx.search || '');
  const requested = cleanRoomId(params.get('room'));
  const skipSaved = params.get('new') === '1';
  let target = requested || (!skipSaved ? cleanRoomId(localStorage.getItem(LAST_ROOM_KEY)) : '');

  if (target && (!room || roomId !== target)) {
    try {
      const result = await api(`/api/rooms/${target}`);
      room = result.room;
      roomId = target;
      identity = loadIdentity(target);
      localStorage.setItem(LAST_ROOM_KEY, target);
    } catch (error) {
      if (requested) toast(error.message || 'Room not found', 'bad');
      if (localStorage.getItem(LAST_ROOM_KEY) === target) localStorage.removeItem(LAST_ROOM_KEY);
      room = null;
      roomId = null;
      identity = null;
    }
  }
  if (!target && room && room.status !== 'settled') {
    // Direct navigation to Play without an invite can return to the current browser's table.
  } else if (!target && room?.status === 'settled') {
    room = null;
    roomId = null;
    identity = null;
  }

  if (!room) return lobby(ctx);
  if (room.status === 'lobby' && !identity) return joinInvitation(ctx);
  if (room.status === 'lobby') return waitingRoom(ctx);
  return table(ctx);
}

function lobby(ctx) {
  const node = document.createElement('div');
  const savedName = localStorage.getItem(NAME_KEY) || '';
  node.innerHTML = `
    <div class="page-head">
      <span class="eyebrow">Room setup · solo or remote multiplayer</span>
      <h1>Pick your table.</h1>
      <p class="lead">Play alone against server-run agents, or invite friends to a shared room.</p>
    </div>
    <div class="lobby">
      <form class="lobby-card" data-solo>
        <span class="eyebrow">Play solo · no invite needed</span>
        <p class="muted" style="font-size:13px">The other seats are filled automatically by agents.</p>
        <label class="field-label">Your display name<input name="soloName" maxlength="12" required autocomplete="nickname" value="${esc(savedName)}" placeholder="e.g. Ada" /></label>
        <label class="field-label">Agent opponents<select name="agentCount"><option value="1">1 agent · 2-player match</option><option value="2">2 agents · 3-player match</option><option value="3">3 agents · 4-player match</option></select></label>
        <label class="field-label">Agent skill<select name="skillLevel"><option value="amateur">Amateur · buys every affordable deed</option><option value="intermediate">Intermediate · keeps a 200-credit reserve</option><option value="professional">Professional · weighs yield and cash on hand</option></select></label>
        <button class="btn primary block" type="submit">Start solo game</button>
        <p class="lobby-note"><span>Choose one skill level for all opponents.</span><span>200-credit buy-in · in-game score only.</span></p>
      </form>
      <form class="lobby-card" data-create>
        <span class="eyebrow">Create a room</span>
        <label class="field-label">Your display name<input name="hostName" maxlength="12" required autocomplete="nickname" value="${esc(savedName)}" placeholder="e.g. Ada" /></label>
        <label class="field-label">Seats<select name="capacity"><option value="2">2 players</option><option value="3">3 players</option><option value="4">4 players</option></select></label>
        <button class="btn primary block" type="submit">Create room</button>
        <p class="lobby-note"><span>The host takes the first seat. The room starts when all seats join.</span><span>200 credits buy-in · in-game score only.</span></p>
      </form>
      <form class="lobby-card" data-join>
        <span class="eyebrow">Join a room</span>
        <label class="field-label">Invite code or link<input name="roomId" maxlength="160" required autocomplete="off" placeholder="Paste the invite link or room code" /></label>
        <label class="field-label">Your display name<input name="guestName" maxlength="12" required autocomplete="nickname" value="${esc(savedName)}" placeholder="e.g. Boro" /></label>
        <button class="btn ghost block" type="submit">Find room</button>
        <p class="lobby-note"><span>Already got a room link?</span><span>Open it in this browser to join or reconnect.</span></p>
      </form>
      <aside class="lobby-side">
        <div class="panel stack"><span class="eyebrow">The board</span><div class="board compact" data-board role="grid" aria-label="Board layout"></div><p class="faint" style="font-size:12px">Sixteen tiles in a ring. Buy deeds, collect rent and try to finish with the highest balance.</p></div>
        <a class="panel stack" href="#/watch" style="text-decoration:none"><span class="eyebrow">Spectate</span><strong>Watch a local bot match</strong><span class="muted" style="font-size:13px">A sample match runs in your browser.</span></a>
      </aside>
    </div>`;
  renderBoard(node.querySelector('[data-board]'), { tiles: ctx.tiles, compact: true });

  node.querySelector('[data-solo]').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    const name = form.elements.soloName.value.trim().slice(0, 12) || 'Player';
    try {
      sfx.click();
      const created = await post('/api/rooms', {
        mode: 'solo',
        agentCount: Number(form.elements.agentCount.value),
        skillLevel: form.elements.skillLevel.value,
        name,
      });
      room = created.room;
      roomId = room.id;
      rememberIdentity(roomId, created);
      localStorage.setItem(NAME_KEY, name);
      lastDice = null;
      location.hash = `#/play?room=${encodeURIComponent(roomId)}`;
    } catch (error) {
      sfx.error();
      toast(error.message || 'Could not start a solo game', 'bad');
      button.disabled = false;
    }
  });

  node.querySelector('[data-create]').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    const name = form.elements.hostName.value.trim().slice(0, 12) || 'Player';
    try {
      sfx.click();
      const created = await post('/api/rooms', { players: Number(form.elements.capacity.value), name });
      room = created.room;
      roomId = room.id;
      rememberIdentity(roomId, created);
      localStorage.setItem(NAME_KEY, name);
      lastDice = null;
      location.hash = `#/play?room=${encodeURIComponent(roomId)}`;
    } catch (error) {
      sfx.error();
      toast(error.message || 'Could not create room', 'bad');
      button.disabled = false;
    }
  });

  node.querySelector('[data-join]').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    const id = cleanRoomId(form.elements.roomId.value);
    const name = form.elements.guestName.value.trim().slice(0, 12) || 'Player';
    if (!id) { toast('Enter a valid room code or invite link.', 'bad'); return; }
    button.disabled = true;
    try {
      const found = await api(`/api/rooms/${id}`);
      room = found.room;
      roomId = id;
      identity = loadIdentity(id);
      if (!identity) {
        if (room.status !== 'lobby') throw new Error('This room has already started and this browser has no saved seat token.');
        const joined = await post(`/api/rooms/${id}/join`, { name });
        room = joined.room;
        rememberIdentity(id, joined);
      }
      localStorage.setItem(NAME_KEY, name);
      location.hash = `#/play?room=${encodeURIComponent(id)}`;
    } catch (error) {
      sfx.error();
      toast(error.message || 'Could not join room', 'bad');
      button.disabled = false;
    }
  });
  return node;
}

function startSocket(ctx, id, token) {
  let stopped = false;
  let socket = null;
  let retryTimer = null;
  let retry = 0;
  const connect = () => {
    if (stopped) return;
    try {
      socket = roomSocket(id, token);
      socket.addEventListener('open', () => { retry = 0; connection = 'connected'; paintCurrent(); });
      socket.addEventListener('message', (event) => {
        try {
          const message = JSON.parse(event.data);
          if (message.type === 'snapshot' && message.room) {
            const oldStatus = room?.status;
            room = message.room;
            connection = 'connected';
            if (oldStatus === 'lobby' && room.status !== 'lobby') {
              ctx.rerender();
              return;
            }
            paintCurrent();
          }
        } catch { /* ignore malformed transient messages */ }
      });
      socket.addEventListener('close', () => {
        connection = 'reconnecting';
        paintCurrent();
        if (!stopped) {
          const delay = Math.min(10000, 500 * (2 ** retry));
          retry = Math.min(retry + 1, 5);
          retryTimer = setTimeout(connect, delay);
        }
      });
      socket.addEventListener('error', () => { connection = 'reconnecting'; paintCurrent(); });
    } catch {
      connection = 'reconnecting';
      retryTimer = setTimeout(connect, 2500);
    }
  };
  connect();
  ctx.onCleanup(() => {
    stopped = true;
    clearTimeout(retryTimer);
    try { socket?.close(); } catch { /* already closed */ }
  });
}

let paintCurrent = () => {};

function joinInvitation(ctx) {
  const node = document.createElement('div');
  node.innerHTML = `<div class="page-head"><span class="eyebrow">Room invitation</span><h1>Join the table.</h1><p class="lead">This room has ${room.capacity} seats. Enter a display name to claim an open seat.</p></div><div class="lobby"><form class="lobby-card" data-join-invite><span class="eyebrow">Room ${esc(room.id.slice(0, 8))}</span><label class="field-label">Your display name<input name="name" maxlength="12" required autocomplete="nickname" value="${esc(localStorage.getItem(NAME_KEY) || '')}" placeholder="e.g. Boro" /></label><button class="btn primary block" type="submit">Join room</button><p class="lobby-note"><span>200 credits buy-in.</span><span>Credits are an in-game score only.</span></p></form><aside class="lobby-side"><div class="panel stack"><span class="eyebrow">Players</span><div class="seat-list" data-players></div><p class="muted" style="font-size:13px">The match starts when every seat is taken.</p></div></aside></div>`;
  const list = node.querySelector('[data-players]');
  list.innerHTML = room.players.map((player, index) => `<div class="seat-input" style="--seat:${seatColor(index)}"><span class="seat-dot" aria-hidden="true"></span><div class="seat-name"><strong>${esc(player.name || `Seat ${index + 1}`)}</strong><span class="muted">${player.staked ? 'joined' : 'open seat'}</span></div></div>`).join('');
  node.querySelector('[data-join-invite]').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    const name = form.elements.name.value.trim().slice(0, 12) || 'Player';
    button.disabled = true;
    try {
      const joined = await post(`/api/rooms/${room.id}/join`, { name });
      room = joined.room;
      roomId = room.id;
      rememberIdentity(roomId, joined);
      localStorage.setItem(NAME_KEY, name);
      ctx.rerender();
    } catch (error) {
      button.disabled = false;
      toast(error.message || 'Could not join room', 'bad');
    }
  });
  return node;
}

function waitingRoom(ctx) {
  const node = document.createElement('div');
  const myId = identity?.playerId;
  node.innerHTML = `
    <div class="page-head"><span class="eyebrow">Room lobby</span><h1>Waiting for the crew.</h1><p class="lead">Share this link with your friends. Play begins once all seats are filled.</p></div>
    <div class="lobby"><section class="lobby-card"><div class="row" style="justify-content:space-between"><span class="eyebrow">Room ${esc(room.id.slice(0, 8))}</span><span class="badge ember" data-connection>${esc(connection)}</span></div><button class="btn primary block" type="button" data-copy>Copy invite link</button><div class="seat-list" data-players></div><p class="lobby-note"><span>${room.players.filter((p) => p.staked).length} of ${room.capacity} seats joined.</span><span>The room expires after seven days without activity.</span></p><button class="btn quiet sm" type="button" data-new>Leave this lobby</button></section><aside class="lobby-side"><div class="panel stack"><span class="eyebrow">Game details</span><strong>200 credits buy-in</strong><span class="muted" style="font-size:13px">24 rounds maximum. Credits are an in-game score only.</span></div></aside></div>`;
  const paint = () => {
    const connectionEl = node.querySelector('[data-connection]');
    if (connectionEl) {
      connectionEl.textContent = connection;
      connectionEl.dataset.connection = connection;
      connectionEl.setAttribute('role', 'status');
      connectionEl.setAttribute('aria-live', 'polite');
    }
    const seatCount = node.querySelector('.lobby-note span:first-child');
    if (seatCount) seatCount.textContent = `${room.players.filter((p) => p.staked).length} of ${room.capacity} seats joined.`;
    const list = node.querySelector('[data-players]');
    if (!list) return;
    list.innerHTML = room.players.map((player, index) => `<div class="seat-input" style="--seat:${seatColor(index)}"><span class="seat-dot" aria-hidden="true"></span><div class="seat-name"><strong>${esc(player.name || `Seat ${index + 1}`)}</strong><span class="muted">${player.id === myId ? 'you' : player.staked ? 'joined' : 'waiting'}</span></div></div>`).join('');
  };
  paintCurrent = paint;
  paint();
  node.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.copy !== undefined) copyInvite(room.id);
    if (button.dataset.new !== undefined) newTable(ctx);
  });
  startSocket(ctx, room.id, identity?.token || '');
  return node;
}

function describe(entry) {
  const player = room.players.find((seat) => seat.id === entry.playerId);
  const who = player ? playerLabel(player) : entry.playerId || 'Player';
  const tile = ctxTiles.find((item) => item.id === (entry.tileId ?? entry.tile ?? entry.pos));
  switch (entry.type) {
    case 'join': return `${who} joined the table.`;
    case 'roll': return `${who} rolled ${entry.dice?.join(' + ')} and moved to ${tile?.name ?? 'a tile'}.`;
    case 'buy': return `${who} bought ${tile?.name ?? 'a deed'} for ${money(entry.price)}.`;
    case 'skip': return `${who} passed on the deed.`;
    case 'held': return `${who} sat the turn out in Hold.`;
    case 'eliminate': return `${who} could not cover the cost and is out.`;
    default: return `${who}: ${entry.type}`;
  }
}
let ctxTiles = [];

function table(ctx) {
  ctxTiles = ctx.tiles;
  const node = document.createElement('div');
  let busy = false;
  const mySeat = () => room.players.findIndex((player) => player.id === identity?.playerId);
  node.innerHTML = `
    <div class="table"><div class="table-main">
      <div class="table-bar"><div class="meta"><div class="stat"><span>Round</span><b data-round>—</b></div><div class="stat"><span>Pot</span><b data-pot>—</b></div><div class="stat"><span>To move</span><b data-turn>—</b></div></div><div class="row"><span class="room-code">room <span data-room>${esc(room.id.slice(0, 8))}</span></span><button class="btn ghost sm" type="button" data-copy>Copy invite</button><span class="badge ember" data-connection>${esc(connection)}</span></div></div>
      <div class="board-wrap board-wrap-3d" data-board-wrap>
        <div class="world-toolbar"><span class="world-brand"><i aria-hidden="true"></i> City exchange · live table</span><div class="world-controls" data-world-controls hidden><button class="world-control" type="button" data-orbit-left aria-label="Rotate board left" title="Rotate left">↶</button><button class="world-control world-mode" type="button" data-board-mode aria-pressed="false" title="Switch to the 2D board">2D</button><button class="world-control" type="button" data-camera-reset aria-label="Reset camera" title="Reset camera">⌖</button><button class="world-control" type="button" data-orbit-right aria-label="Rotate board right" title="Rotate right">↷</button></div></div>
        <div class="world-stage"><div class="world-board" data-world-board tabindex="0" role="img" aria-label="Interactive 3D view of the sixteen-tile game board. Drag to rotate; use the board view button for the accessible 2D board."></div><div class="world-corner"><span data-world-room>TABLE · —</span><span data-world-sync>SYNC · CONNECTING</span></div><div class="world-inspector" data-world-inspector aria-live="polite">Sixteen districts · select a tile to inspect</div></div>
        <div class="board board-fallback" data-board role="grid" aria-label="Accessible 2D game board"></div>
      </div><div class="action-panel" data-actions></div><div data-settle></div>
    </div><aside class="rail"><div class="panel stack"><div class="row" style="justify-content:space-between"><span class="eyebrow">Seats</span><span class="mono" data-status></span></div><ul class="seats" data-seats></ul></div><div class="feed"><div class="feed-head"><span>Table feed</span><span data-feed-count></span></div><ol class="feed-list" data-feed></ol></div><p class="faint">No real-money play. The server coordinates this room; it is not independently verified.</p><a class="btn quiet sm" href="#/play?new=1">Create another room</a></aside></div>`;

  const boardEl = node.querySelector('[data-board]');
  const boardWrap = node.querySelector('[data-board-wrap]');
  const worldRoot = node.querySelector('[data-world-board]');
  const worldControls = node.querySelector('[data-world-controls]');
  const worldMode = node.querySelector('[data-board-mode]');
  const worldInspector = node.querySelector('[data-world-inspector]');
  const worldStatus = document.createElement('p');
  worldStatus.className = 'world-status';
  worldStatus.setAttribute('role', 'status');
  worldStatus.setAttribute('aria-live', 'polite');
  worldStatus.hidden = true;
  worldRoot.closest('.world-stage').before(worldStatus);
  const worldRoom = node.querySelector('[data-world-room]');
  const worldSync = node.querySelector('[data-world-sync]');
  const seatsEl = node.querySelector('[data-seats]');
  const actionsEl = node.querySelector('[data-actions]');
  const feedEl = node.querySelector('[data-feed]');
  const settleEl = node.querySelector('[data-settle]');
  const ownToken = identity?.token || '';
  let worldBoard = null;
  let viewAlive = true;

  function showWebGLFallback() {
    boardWrap.classList.add('webgl-context-lost');
    worldControls.hidden = true;
    worldStatus.textContent = 'The 3D view lost its graphics context. The accessible 2D board is shown while the browser attempts to restore 3D.';
    worldStatus.hidden = false;
  }

  function showWebGLRestored() {
    boardWrap.classList.remove('webgl-context-lost');
    worldControls.hidden = false;
    worldStatus.textContent = 'The 3D board has been restored.';
    worldStatus.hidden = false;
  }

  function paint() {
    if (!room) return;
    node.querySelector('[data-round]').textContent = `${Math.min(room.round, 24)}/24`;
    node.querySelector('[data-pot]').textContent = money(room.pot);
    node.querySelector('[data-turn]').textContent = room.status === 'settled' ? 'match over' : playerLabel(room.players[room.turn], room.turn);
    node.querySelector('[data-status]').textContent = room.status === 'settled' ? 'match over' : `round ${Math.min(room.round, 24)}`;
    const connectionEl = node.querySelector('[data-connection]');
    connectionEl.textContent = connection;
    connectionEl.dataset.connection = connection;
    const copyButton = node.querySelector('[data-copy]');
    copyButton.textContent = room.players.some((player) => player.kind === 'agent') ? 'Copy table link' : 'Copy invite';
    const names = room.players.map((player, index) => player.name || `Seat ${index + 1}`);
    renderBoard(boardEl, { tiles: ctx.tiles, room, names, dice: lastDice });
    worldRoom.textContent = `TABLE · ${room.id.slice(0, 8).toUpperCase()}`;
    worldSync.textContent = `SYNC · ${connection.toUpperCase()}`;
    worldSync.dataset.state = connection;
    worldBoard?.update(room, lastDice);
    seatsEl.innerHTML = room.players.map((player, index) => {
      const active = index === room.turn && room.status === 'active';
      return `<li class="seat ${active ? 'active' : ''} ${player.out ? 'out' : ''}" style="--seat:${seatColor(index)}"><span class="seat-dot" aria-hidden="true"></span><span class="seat-name"><strong>${esc(playerLabel(player, index))}${player.id === identity?.playerId ? ' (you)' : ''}</strong><span class="bar"><i style="width:${Math.min(100, Math.round(player.balance / 20))}%"></i></span></span><span class="seat-balance">${money(player.balance)}<small>${player.out ? 'out' : 'credits'}</small></span></li>`;
    }).join('');

    const seatIndex = mySeat();
    const isMine = seatIndex >= 0 && seatIndex === (room.pendingBuy?.playerId ? room.players.findIndex((p) => p.id === room.pendingBuy.playerId) : room.turn);
    if (room.status === 'settled') {
      const winnerIndex = room.result?.winnerIdx ?? 0;
      const winner = playerLabel(room.players[winnerIndex], winnerIndex);
      actionsEl.innerHTML = `<div class="settle"><div class="settle-head"><span class="eyebrow">Match over · score only</span><h2><em>${esc(winner)}</em> takes the ${money(room.result?.pot ?? room.pot)}-credit pot.</h2></div><p class="muted">No real money or token is paid out.</p><button class="btn ghost sm" type="button" data-verify>Verify dice sequence</button><span class="mono" data-verify-result aria-live="polite"></span><details><summary>Reveal the seed and commitment</summary><p>Seed: <code>${esc(room.seed || '')}</code></p><p>SHA-256 commitment: <code>${esc(room.commitment || '')}</code></p></details></div>`;
    } else if (seatIndex < 0) {
      actionsEl.innerHTML = '<p class="hint">You are viewing this room. Only seated players can take turns.</p>';
    } else if (!isMine) {
      const currentIndex = room.pendingBuy?.playerId ? room.players.findIndex((p) => p.id === room.pendingBuy.playerId) : room.turn;
      actionsEl.innerHTML = `<p class="hint">Waiting for <strong>${esc(playerLabel(room.players[currentIndex], currentIndex))}</strong>.</p>`;
    } else if (room.pendingBuy) {
      const tile = ctx.tiles[room.pendingBuy.tileId];
      actionsEl.innerHTML = `<div class="buy-card"><span class="eyebrow">Deed open</span><span class="tile-name">${esc(tile.name)}</span><span class="buy-meta"><span>Price ${money(tile.price)}</span><span>Rent ${money(tile.rent)}</span></span></div><div class="action-main"><button class="btn primary" type="button" data-action="buy">Buy for ${money(tile.price)}</button><button class="btn ghost" type="button" data-action="skip">Pass</button></div><p class="hint">Your turn to decide.</p>`;
    } else {
      actionsEl.innerHTML = '<button class="btn primary btn-roll" type="button" data-action="roll">Roll dice</button><p class="hint">Your turn · press <span class="mono">R</span> to roll.</p>';
    }
    const entries = (room.log || []).slice(-40).reverse();
    feedEl.innerHTML = entries.map((entry, index) => `<li><span class="n">${String(room.log.length - index).padStart(2, '0')}</span><span>${esc(describe(entry))}</span></li>`).join('');
    node.querySelector('[data-feed-count]').textContent = `${room.log?.length || 0} moves`;
  }
  paintCurrent = paint;

  async function act(type) {
    if (busy || !ownToken || room.status !== 'active') return;
    busy = true;
    try {
      if (type === 'roll') sfx.roll(); else if (type === 'buy') sfx.coin(); else sfx.click();
      const result = await post(`/api/rooms/${room.id}/action`, { type }, { headers: { authorization: `Bearer ${ownToken}` } });
      room = result.room;
      const latestRoll = [...room.log].reverse().find((entry) => entry.type === 'roll');
      if (type === 'roll' && latestRoll) lastDice = latestRoll.dice;
      paint();
    } catch (error) {
      sfx.error();
      toast(error.message || 'Move could not be sent', 'bad');
    } finally {
      busy = false;
    }
  }

  async function verifyDice() {
    const output = node.querySelector('[data-verify-result]');
    const button = node.querySelector('[data-verify]');
    if (!output || !button || room.status !== 'settled' || !room.seed || !room.commitment) return;
    button.disabled = true;
    output.textContent = 'Checking…';
    try {
      const result = await verifyDiceLog(room.seed, room.commitment, room.log);
      output.textContent = result.valid
        ? `Verified ${result.rollCount} rolls against the published commitment.`
        : 'Verification failed. The seed or recorded dice do not match.';
      output.className = `mono ${result.valid ? '' : 'bad'}`;
    } catch (error) {
      output.textContent = `Could not verify: ${error.message}`;
      output.className = 'mono bad';
    } finally {
      button.disabled = false;
    }
  }

  node.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.copy !== undefined) copyInvite(room.id);
    if (button.dataset.action) act(button.dataset.action);
    if (button.dataset.verify !== undefined) verifyDice();
    if (button.dataset.orbitLeft !== undefined) worldBoard?.rotate(-1);
    if (button.dataset.orbitRight !== undefined) worldBoard?.rotate(1);
    if (button.dataset.cameraReset !== undefined) worldBoard?.resetCamera();
    if (button.dataset.boardMode !== undefined) {
      const showLegacy = boardWrap.classList.toggle('show-legacy');
      button.textContent = showLegacy ? '3D' : '2D';
      button.setAttribute('aria-pressed', String(showLegacy));
      button.title = showLegacy ? 'Switch to the 3D board' : 'Switch to the 2D board';
    }
  });
  const onKey = (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.target.closest('input, textarea, select, [contenteditable]')) return;
    const key = event.key.toLowerCase();
    if (key === 'r' && !room.pendingBuy) act('roll');
    else if (key === 'b' && room.pendingBuy) act('buy');
    else if (key === 's' && room.pendingBuy) act('skip');
  };
  document.addEventListener('keydown', onKey);
  ctx.onCleanup(() => document.removeEventListener('keydown', onKey));
  ctx.onCleanup(() => {
    viewAlive = false;
    worldBoard?.dispose();
  });
  requestAnimationFrame(() => {
    if (!viewAlive || !node.isConnected) return;
    mountThreeBoard(worldRoot, ctx.tiles, {
      onContextLost: showWebGLFallback,
      onContextRestored: showWebGLRestored,
      onSelect: (tile) => {
        const detail = tile.kind === 'property'
          ? `District ${tile.tier} · ${tile.price} to claim · ${tile.rent} rent`
          : tile.kind === 'tax' ? `City levy · pay ${tile.amount}`
            : tile.kind === 'jail' ? 'Hold · miss one turn'
              : tile.kind === 'start' ? 'Start · the city begins here'
                : 'Rest · a quiet tile';
        worldInspector.textContent = `${tile.name} · ${detail}`;
      },
    }).then((visual) => {
      if (!visual) return;
      if (!viewAlive || !node.isConnected) {
        visual.dispose();
        return;
      }
      worldBoard = visual;
      boardWrap.classList.add('has-world-3d');
      worldControls.hidden = false;
      if (worldBoard.contextLost) showWebGLFallback();
      worldBoard.update(room, lastDice);
    });
  });
  startSocket(ctx, room.id, ownToken);
  paint();
  return node;
}

function newTable(ctx) {
  room = null;
  roomId = null;
  identity = null;
  lastDice = null;
  localStorage.removeItem(LAST_ROOM_KEY);
  location.hash = '#/play?new=1';
  if (location.hash === '#/play?new=1') ctx.rerender();
}
