// Compact field guide for the remote online game.

let scrim = null;
let lastFocus = null;

function build() {
  scrim = document.createElement('div');
  scrim.className = 'help-scrim';
  scrim.hidden = true;
  scrim.innerHTML = `
    <div class="help-modal" role="dialog" aria-modal="true" aria-labelledby="help-title" tabindex="-1">
      <header class="help-head">
        <div><span class="eyebrow">Field guide</span><h2 id="help-title">How Forge Fair works</h2><p class="muted">A 16-tile property game for friends on separate devices.</p></div>
        <button class="icon-btn" type="button" data-help-close aria-label="Close help">✕</button>
      </header>
      <div class="help-body">
        <section class="help-block">
          <h3>Start a remote table</h3>
          <p>Create a room, choose two to four seats, then share its invite link. Friends open the link, choose a display name and join from their own devices. The room starts when every seat is filled; a seat can reconnect from the same browser.</p>
        </section>
        <section class="help-block">
          <h3>The match</h3>
          <p>Each seat buys in for 200 credits. On your turn, roll two dice, move clockwise from Start, and resolve the tile: buy an unowned deed, pay rent to its owner, or pay a toll into the pot. The match ends when one solvent seat remains or after round 24; the highest balance takes the pot.</p>
        </section>
        <section class="help-block">
          <h3>Credits are only a score</h3>
          <p>Forge Fair has no deposits, withdrawals, wallet or real-money payout. Credits stay inside the table: buys and tolls feed the pot, rent moves between seats, and the pot is awarded as an in-game score.</p>
        </section>
        <section class="help-block">
          <h3>What the server does</h3>
          <p>The room service validates turns and keeps the shared state. After a match, you can check the recorded dice sequence against a commitment published before play. That is a transparency check, not an independent way to verify the operator; players still trust the service to run rooms honestly.</p>
        </section>
      </div>
      <footer class="help-foot"><a class="btn primary" href="#/tutorial" data-help-close>Quick tutorial</a><a class="btn ghost" href="#/guide" data-help-close>Full rulebook</a><a class="btn quiet" href="#/privacy" data-help-close>Privacy</a></footer>
    </div>`;
  document.body.append(scrim);
  scrim.addEventListener('click', (event) => {
    if (event.target === scrim || event.target.closest('[data-help-close]')) close();
  });
}

export function openHelp() {
  if (!scrim) build();
  lastFocus = document.activeElement;
  scrim.hidden = false;
  document.body.classList.add('help-open');
  requestAnimationFrame(() => scrim.querySelector('.help-modal')?.focus());
}

export function closeHelp() {
  if (!scrim || scrim.hidden) return;
  scrim.hidden = true;
  document.body.classList.remove('help-open');
  if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
  lastFocus = null;
}

function close() { closeHelp(); }

export function wireHelp() {
  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-open-help]')) {
      event.preventDefault();
      openHelp();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeHelp();
  });
}
