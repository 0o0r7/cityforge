// Spectate: run a narrated bot match locally in this browser.

import { runBot } from '../../../src/demo.js';
import { apply, createGame, settle } from '../../../src/engine/game.js';
import { renderBoard } from '../board.js';
import { mountThreeBoard } from '../three-board.js';
import { sfx } from '../sound.js';
import { esc, money, seatColor, seatName, toast } from '../ui.js';

const BOT_NAMES = ['Ada', 'Boro', 'Cy'];
const ACTION_LABEL = { roll: 'rolls', buy: 'buys', skip: 'passes', join: 'buys in' };
let demo = null;
let timer = null;

function newSeed() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function watchView(ctx) { return demo ? player(ctx) : intro(ctx); }

function intro(ctx) {
  const node = document.createElement('div');
  node.innerHTML = `<div class="page-head"><span class="eyebrow">Spectate</span><h1>Watch the machine play.</h1><p class="lead">Run a complete sample match in your browser. Every move is narrated and the board updates as the bot plays.</p></div><div class="lobby"><div class="lobby-card"><span class="eyebrow">Ready when you are</span><p class="lead" style="font-size:14px">The bot keeps 200 credits in reserve after a purchase. A match usually takes 40–90 moves.</p><button class="btn primary block" type="button" data-run>Run a bot match</button><div class="lobby-note"><span>This demo runs locally in your browser.</span><span>No account, wallet or server room is created.</span></div></div><aside class="lobby-side"><a class="panel stack" href="#/play" style="text-decoration:none"><span class="eyebrow">Your turn</span><strong>Play online with friends</strong><span class="muted" style="font-size:13px">Invite two to four players on separate devices.</span></a></aside></div>`;
  node.querySelector('[data-run]').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    button.textContent = 'Running the match…';
    try {
      const seed = newSeed();
      const playerIds = BOT_NAMES.map((_, i) => `p${i + 1}`);
      let state = await createGame({ seed, players: playerIds });
      const actions = [];
      for (const playerId of playerIds) {
        const action = { type: 'join', playerId };
        state = await apply(state, action, seed);
        actions.push(action);
      }
      const room = { seed, playerIds, actions, state };
      const { frames } = await runBot(room, BOT_NAMES);
      demo = { id: 'local-demo', seed, players: playerIds, frames, index: 0, playing: true, speed: 2 };
      ctx.rerender();
    } catch (error) {
      button.disabled = false;
      button.textContent = 'Run a bot match';
      toast(error.message, 'bad');
    }
  });
  return node;
}

function player(ctx) {
  const { tiles } = ctx;
  const node = document.createElement('div');
  node.innerHTML = `<div class="watch"><div class="table-main"><div class="table-bar"><div class="meta"><div class="stat"><span>Round</span><b data-round>—</b></div><div class="stat"><span>Pot</span><b data-pot>—</b></div><div class="stat"><span>To move</span><b data-turn>—</b></div></div><span class="badge ember">local bot demo</span></div><div class="board-wrap board-wrap-3d" data-board-wrap><div class="world-toolbar"><span class="world-brand"><i aria-hidden="true"></i> City exchange · demo replay</span><div class="world-controls" data-world-controls hidden><button class="world-control" type="button" data-orbit-left aria-label="Rotate board left" title="Rotate left">↶</button><button class="world-control world-mode" type="button" data-board-mode aria-pressed="false" title="Switch to the 2D board">2D</button><button class="world-control" type="button" data-camera-reset aria-label="Reset camera" title="Reset camera">⌖</button><button class="world-control" type="button" data-orbit-right aria-label="Rotate board right" title="Rotate right">↷</button></div></div><div class="world-stage"><div class="world-board" data-world-board tabindex="0" role="img" aria-label="Interactive 3D view of the sixteen-tile bot match board. Drag to rotate; use the board view button for the accessible 2D board."></div><div class="world-corner"><span data-world-room>LOCAL · DEMO</span><span data-world-sync>SYNC · LOCAL</span></div><div class="world-inspector" data-world-inspector aria-live="polite">Sixteen districts · select a tile to inspect</div></div><div class="board board-fallback compact" data-board role="grid" aria-label="Accessible 2D bot match board"></div></div><div class="watch-controls"><button class="btn primary sm" type="button" data-toggle>Pause</button><button class="btn ghost sm" type="button" data-step>Step</button><button class="btn quiet sm" type="button" data-restart>Restart</button><div class="segmented" role="group" aria-label="Playback speed">${[1,2,4].map((s) => `<button type="button" data-speed="${s}" aria-pressed="${s === demo.speed}">${s}×</button>`).join('')}</div><span class="spacer"></span><span class="mono" data-count>0 / 0</span><div class="progress"><i data-progress style="width:0%"></i></div></div><div data-settle></div></div><aside class="rail"><div class="narration"><div class="row" style="justify-content:space-between"><span class="eyebrow">Commentary</span><span class="mono">${esc(demo.id)}</span></div><div class="now"><span class="who" data-who>—</span><span class="line" data-line>—</span></div><ol class="narration-list" data-list></ol></div><div class="panel stack"><span class="eyebrow">Seats</span><ul class="seats" data-seats></ul></div></aside></div>`;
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
  const seatsEl = node.querySelector('[data-seats]');
  const settleEl = node.querySelector('[data-settle]');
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
    const frame = demo.frames[demo.index];
    if (!frame) return;
    const state = frame.state;
    node.querySelector('[data-round]').textContent = `${Math.min(state.round, 24)}/24`;
    node.querySelector('[data-pot]').textContent = money(state.pot);
    node.querySelector('[data-turn]').textContent = state.status === 'settled' ? 'match over' : seatName(state.turn, BOT_NAMES);
    node.querySelector('[data-count]').textContent = `${demo.index + 1} / ${demo.frames.length}`;
    node.querySelector('[data-progress]').style.width = `${Math.round(((demo.index + 1) / demo.frames.length) * 100)}%`;
    node.querySelector('[data-toggle]').textContent = demo.playing ? 'Pause' : 'Play';
    renderBoard(boardEl, { tiles, room: state, names: BOT_NAMES, dice: frame.dice, compact: true, rolling: frame.action === 'roll' });
    worldBoard?.update(state, frame.dice);
    const playerIndex = demo.players.indexOf(frame.playerId);
    node.querySelector('[data-who]').textContent = playerIndex >= 0 ? `${seatName(playerIndex, BOT_NAMES)} ${ACTION_LABEL[frame.action] ?? 'moves'}` : 'table';
    node.querySelector('[data-line]').textContent = frame.narration;
    const from = Math.max(0, demo.index - 24);
    node.querySelector('[data-list]').innerHTML = demo.frames.slice(from, demo.index + 1).map((item, i) => `<li class="${from + i === demo.index ? 'current' : 'seen'}"><span class="n">${String(item.n).padStart(2, '0')}</span><span>${esc(item.narration)}</span></li>`).join('');
    seatsEl.innerHTML = state.players.map((seat, i) => {
      const active = i === state.turn && state.status === 'active';
      return `<li class="seat ${active ? 'active' : ''} ${seat.out ? 'out' : ''}" style="--seat:${seatColor(i)}"><span class="seat-dot" aria-hidden="true"></span><span class="seat-name"><strong>${esc(seatName(i, BOT_NAMES))}</strong><span class="bar"><i style="width:${Math.min(100, Math.round(seat.balance / 20))}%"></i></span></span><span class="seat-balance">${money(seat.balance)}<small>${seat.out ? 'out' : 'credits'}</small></span></li>`;
    }).join('');
    if (demo.index === demo.frames.length - 1 && state.status === 'settled' && !settleEl.dataset.done) {
      settleEl.dataset.done = 'yes';
      const result = settle(state);
      settleEl.innerHTML = `<div class="settle"><div class="settle-head"><span class="eyebrow">End of match · score only</span><h2><em>${esc(seatName(result.winnerIdx, BOT_NAMES))}</em> takes the ${money(result.pot)}-credit pot.</h2></div><p class="muted">This is an in-game score, not a payment.</p><details><summary>Reveal the demo seed</summary><code>${esc(demo.seed)}</code></details></div>`;
      sfx.win();
    }
  }
  function schedule() {
    clearTimeout(timer);
    if (!demo?.playing) return;
    timer = setTimeout(() => {
      if (demo.index < demo.frames.length - 1) { demo.index += 1; paint(); schedule(); }
      else { demo.playing = false; paint(); }
    }, Math.round(1000 / demo.speed));
  }
  node.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.orbitLeft !== undefined) {
      worldBoard?.rotate(-1);
      return;
    }
    if (button.dataset.orbitRight !== undefined) {
      worldBoard?.rotate(1);
      return;
    }
    if (button.dataset.cameraReset !== undefined) {
      worldBoard?.resetCamera();
      return;
    }
    if (button.dataset.boardMode !== undefined) {
      const showLegacy = boardWrap.classList.toggle('show-legacy');
      button.textContent = showLegacy ? '3D' : '2D';
      button.setAttribute('aria-pressed', String(showLegacy));
      button.title = showLegacy ? 'Switch to the 3D board' : 'Switch to the 2D board';
      return;
    }
    if (button.dataset.toggle !== undefined) {
      demo.playing = !demo.playing;
      if (demo.playing && demo.index === demo.frames.length - 1) { demo.index = 0; settleEl.replaceChildren(); delete settleEl.dataset.done; }
      paint(); schedule();
    } else if (button.dataset.step !== undefined) {
      demo.playing = false; demo.index = Math.min(demo.frames.length - 1, demo.index + 1); paint(); schedule();
    } else if (button.dataset.restart !== undefined) {
      demo.index = 0; demo.playing = true; settleEl.replaceChildren(); delete settleEl.dataset.done; paint(); schedule();
    } else if (button.dataset.speed !== undefined) {
      demo.speed = Number(button.dataset.speed);
      node.querySelectorAll('[data-speed]').forEach((entry) => entry.setAttribute('aria-pressed', String(Number(entry.dataset.speed) === demo.speed)));
      schedule();
    }
  });
  ctx.onCleanup(() => clearTimeout(timer));
  ctx.onCleanup(() => {
    viewAlive = false;
    worldBoard?.dispose();
  });
  requestAnimationFrame(() => {
    if (!viewAlive || !node.isConnected) return;
    mountThreeBoard(worldRoot, tiles, {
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
      const frame = demo.frames[demo.index];
      if (frame) worldBoard.update(frame.state, frame.dice);
    });
  });
  paint(); schedule();
  return node;
}
