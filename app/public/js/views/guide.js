// Full rulebook for the remote version of Forge Fair.

import { esc, money } from '../ui.js';

export function guideView({ tiles }) {
  const rows = tiles.map((tile) => {
    const kind = tile.kind === 'property' ? `Deed · tier ${tile.tier}` : tile.kind === 'tax' ? 'Toll' : tile.kind === 'jail' ? 'Hold' : tile.kind === 'start' ? 'Start' : 'Rest';
    const price = tile.kind === 'property' ? money(tile.price) : '—';
    const effect = tile.kind === 'property' ? `Rent ${money(tile.rent)} to the owner` : tile.kind === 'tax' ? `${money(tile.amount)} into the pot` : tile.kind === 'jail' ? 'Miss your next turn' : tile.kind === 'start' ? 'No bonus' : 'No effect';
    return `<tr><td>${esc(tile.name)}</td><td>${esc(kind)}</td><td>${price}</td><td>${esc(effect)}</td></tr>`;
  }).join('');

  const node = document.createElement('div');
  node.innerHTML = `
    <div class="page-head"><span class="eyebrow">Full rulebook</span><h1>Sixteen tiles. One shared pot.</h1><p class="lead">A quick reference for every move, deed and end condition in the online game. Learn the flow first with the <a href="#/tutorial">four-step tutorial</a>.</p></div>
    <div class="guide">
      <nav class="guide-nav" aria-label="Rulebook sections"><a href="#/guide#objective">Objective</a><a href="#/guide#setup">Set up</a><a href="#/guide#turn">A turn</a><a href="#/guide#board">The board</a><a href="#/guide#credits">Credits</a><a href="#/guide#elimination">Elimination</a><a href="#/guide#endgame">Endgame</a><a href="#/guide#online">Online rooms</a><a href="#/guide#faq">FAQ</a></nav>
      <div class="guide-body">
        <section class="guide-block" id="objective"><span class="eyebrow">The goal</span><h2>Finish with the largest balance.</h2><p>The winner is the solvent player with the highest balance when only one player remains or the match reaches its limit. That player takes the pot as an in-game score. There is no real-money prize.</p></section>
        <section class="guide-block" id="setup"><span class="eyebrow">Before the first roll</span><h2>Fill every seat.</h2><ul><li>A room holds two to four players on separate devices.</li><li>Each seat starts with 1,000 credits and pays a 200-credit buy-in into the pot, leaving 800 credits in the player’s balance.</li><li>The host occupies seat one. The match starts when every selected seat joins.</li><li>The room creator shares the invite link. Display names are limited to 12 characters.</li></ul></section>
        <section class="guide-block" id="turn"><span class="eyebrow">On your turn</span><h2>Roll, move clockwise, resolve the tile.</h2><ul><li>Roll two dice and move by their total.</li><li>If you land on an unowned property and can afford it, choose Buy or Pass.</li><li>If another active player owns the property, pay its rent directly to them.</li><li>A Toll, Levy or Gate Duty costs 50 credits into the pot.</li><li>Landing on Hold makes you miss your next turn. Rest and Well do nothing.</li><li>Keyboard shortcuts: <span class="mono">R</span> to roll, <span class="mono">B</span> to buy, and <span class="mono">S</span> to pass.</li></ul></section>
        <section class="guide-block" id="board"><span class="eyebrow">Tile reference</span><h2>Every stop on the ring.</h2><div class="tile-table-wrap"><table class="tile-table"><thead><tr><th>Tile</th><th>Type</th><th>Price</th><th>Effect</th></tr></thead><tbody>${rows}</tbody></table></div></section>
        <section class="guide-block" id="credits"><span class="eyebrow">Scoring</span><h2>The pot is a score, not money.</h2><p>Buy-ins, property purchases, tolls and eliminated players’ remaining balances go into the pot. Rent transfers between players. Nothing can be deposited, withdrawn, transferred outside the match or redeemed.</p></section>
        <section class="guide-block" id="elimination"><span class="eyebrow">When a player is out</span><h2>Debts can end a seat.</h2><p>If a player cannot pay rent or a toll, they are eliminated. Their remaining balance moves into the pot and their deeds return to the market. The match continues with the remaining solvent players.</p></section>
        <section class="guide-block" id="endgame"><span class="eyebrow">The final tally</span><h2>One solvent seat or round 24.</h2><p>The game ends when one solvent player remains or the round limit is reached. At settlement, the player with the highest balance wins the pot as a closed in-game score. The rules do not send a payment.</p></section>
        <section class="guide-block" id="online"><span class="eyebrow">Remote rooms</span><h2>One shared state, separate browsers.</h2><p>The room service validates whose turn it is, saves the room and broadcasts updates. Refreshing the same browser reconnects using its saved seat token. Clearing site data removes that token; there is no account recovery. Rooms expire after seven days without activity.</p><p>Everyone with the room ID can read the public board and recent moves. The server is authoritative, but players trust its operator to run the match honestly. A post-match dice check is a transparency feature, not independent operator-proof or an anti-cheat guarantee.</p></section>
        <section class="guide-block" id="faq"><span class="eyebrow">Quick answers</span><h2>Before you invite the crew.</h2>
          <details class="faq"><summary>Can we play from different devices?</summary><p>Yes. Each person opens the same invite link in their own browser and takes an open seat.</p></details>
          <details class="faq"><summary>What if I refresh?</summary><p>The room state remains on the service, and the same browser can reconnect with its saved token. If browser storage is cleared, that seat cannot be recovered.</p></details>
          <details class="faq"><summary>Can I watch without joining?</summary><p>Room snapshots are readable to anyone who knows the room ID. The local bot demo is available from the Spectate page.</p></details>
          <details class="faq"><summary>Is it gambling or a payment game?</summary><p>No. Credits are only a closed match score. The app has no wallet, deposits, withdrawals or real-money payout.</p></details>
          <details class="faq"><summary>Is the server independently verified?</summary><p>No. The service checks turns and legal actions, but users trust it to run the game honestly. The post-match dice check does not change that trust model.</p></details>
        </section>
      </div>
    </div>`;
  return node;
}
