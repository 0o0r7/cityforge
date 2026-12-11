// Landing page: game identity and overview, separate from the game lobby at #/play.

import { renderBoard } from '../board.js';

const PREVIEW_ROOM = {
  players: [
    { id: 'p1', name: 'Ada', balance: 770, pos: 3, out: false },
    { id: 'p2', name: 'Boro', balance: 420, pos: 9, out: false },
    { id: 'p3', name: 'Cy', balance: 1010, pos: 13, out: false },
  ],
  owners: { 1: 'p1', 4: 'p3', 11: 'p3', 14: 'p2' },
  pot: 1860, turn: 2, round: 9, status: 'active', pendingBuy: null,
};

export function homeView({ tiles }) {
  const node = document.createElement('div');
  node.innerHTML = `
    <section class="hero home-hero">
      <div class="hero-copy">
        <div class="hero-brand" aria-label="Forge Fair — tactical city exchange">
          <span class="hero-brand-mark" aria-hidden="true"><img src="/forge-mark.svg" alt="" /></span>
          <span class="hero-brand-copy"><strong><span>FORGE</span><em>FAIR</em></strong><small>TACTICAL CITY EXCHANGE</small></span>
        </div>
        <span class="hero-kicker"><i class="signal-dot" aria-hidden="true"></i>REMOTE MULTIPLAYER · SOLO AGENTS</span>
        <p class="hero-overline">A STRATEGY GAME FOR THE CITY AFTER DARK</p>
        <h1>Own the block.<br /><em>Outlast the table.</em></h1>
        <p class="lead">Claim city districts, build your score and outplay the table. Go solo against server-run agents or bring your crew into a shared room—every seat sees the same live board.</p>
        <div class="hero-actions">
          <a class="btn primary" href="#/play">Enter the game <span aria-hidden="true">↗</span></a>
          <a class="btn ghost" href="#/tutorial">See how to play</a>
        </div>
        <div class="hero-facts"><span>Solo vs. agents</span><span>Invite-link rooms</span><span>Score-only matches</span></div>
      </div>
      <div class="hero-art" aria-label="Sample Forge Fair board state">
        <div class="case-topline"><span><i class="signal-dot" aria-hidden="true"></i> CITY EXCHANGE / TABLE PREVIEW</span><span class="machine-id">SIM-09 · DEMO DATA</span></div>
        <div class="board-wrap"><div class="board compact" data-preview-board role="grid" aria-label="Sample 16-tile game board"></div></div>
        <div class="case-readout" aria-label="Sample match details">
          <div class="readout-cell"><span>Round</span><strong>09 / 24</strong></div>
          <div class="readout-cell"><span>Shared pot</span><strong class="hot">1,860 cr</strong></div>
          <div class="readout-cell"><span>Players</span><strong>03 / 03</strong></div>
        </div>
        <div class="case-foot"><span>Sample state · not a live match</span><span>16 tiles · clockwise</span></div>
      </div>
    </section>

    <div class="game-specs" aria-label="Game format">
      <div class="game-spec"><b>01</b> 16-tile board</div><div class="game-spec"><b>02–04</b> players</div><div class="game-spec"><b>24</b> rounds max</div><div class="game-spec"><b>0</b> real-money stakes</div>
    </div>

    <section class="section">
      <div class="section-head"><span class="eyebrow">The match loop</span><h2>From invite to final tally.</h2><p class="lead">A shared table keeps everyone on the same turn, without accounts or downloads.</p></div>
      <div class="steps">
        <article class="step"><span class="n">01</span><h3>Pick your table</h3><p>Play solo against one to three agents, choose their skill, or open an invite room for friends.</p></article>
        <article class="step"><span class="n">02</span><h3>Trade the turn</h3><p>Roll two dice, move around the board, buy an open deed or choose to pass. Every player sees each update.</p></article>
        <article class="step"><span class="n">03</span><h3>Hold your ground</h3><p>Pay rent or tolls, protect your balance, and try to finish with the strongest score.</p></article>
      </div>
    </section>

    <section class="section">
      <div class="section-head"><span class="eyebrow">The city is the strategy</span><h2>Small board. Sharp choices.</h2><p class="lead">No sprawling menus: the board, the pot and whose turn it is stay in view.</p></div>
      <div class="feature-grid">
        <article class="feature"><span class="glyph" aria-hidden="true">↻</span><div><h3>One shared table</h3><p>Whether the opponents are friends or server-run agents, the room service checks turns and keeps the state in sync.</p></div></article>
        <article class="feature"><span class="glyph" aria-hidden="true">⌂</span><div><h3>Deeds with a price</h3><p>Affordable, unowned properties can be bought; rivals landing on a deed pay its printed rent.</p></div></article>
        <article class="feature"><span class="glyph" aria-hidden="true">◎</span><div><h3>One visible pot</h3><p>Buy-ins, purchases and tolls feed the pot. Rent moves between players, not into the pot.</p></div></article>
        <article class="feature"><span class="glyph" aria-hidden="true">◷</span><div><h3>Reconnect from your seat</h3><p>Your browser keeps a seat token for the room. Refresh to return; clearing site data removes that saved seat.</p></div></article>
      </div>
    </section>

    <section class="section">
      <div class="cta-band"><div><span class="eyebrow">Your crew is one link away</span><h2 style="font-size:1.55rem;margin-top:8px">Deal in after dark.</h2><p class="muted" style="margin-top:8px">No sign-up · no wallet · no cash-out · just a shared score.</p></div><div class="row"><a class="btn primary" href="#/play">Enter the game</a><a class="btn ghost" href="#/guide">Read the rulebook</a></div></div>
    </section>`;
  renderBoard(node.querySelector('[data-preview-board]'), { tiles, room: PREVIEW_ROOM, names: ['Ada', 'Boro', 'Cy'], compact: true });
  return node;
}
