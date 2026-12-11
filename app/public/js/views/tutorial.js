// A short, keyboard-accessible onboarding path before the full rulebook.

const LESSONS = [
  {
    label: 'Seat the table', hint: 'Set up a room', title: 'One room. Your people.',
    body: 'Create a room with two to four seats. The host takes seat one, then shares the invite link. Friends open it on their own devices and choose a display name. The match begins when every seat is filled.',
    tip: 'No account or download is needed. Keep the invite link between the people you want at your table.',
  },
  {
    label: 'Build the pot', hint: 'Know the score', title: 'Credits are game points.',
    body: 'Every player begins with 1,000 credits. Joining the room puts a 200-credit buy-in into the shared pot, leaving 800 in that player’s balance. Credits stay inside the match: there are no deposits, withdrawals or real-money payouts.',
    tip: 'Buying a deed also moves its price into the pot. Rent is different: it transfers directly to the property owner.',
  },
  {
    label: 'Take a turn', hint: 'Roll and resolve', title: 'Read the block you land on.',
    body: 'Roll two dice and move clockwise. If you land on an affordable, unowned deed, choose Buy or Pass. A rival’s deed charges rent; a toll adds 50 credits to the pot. Hold costs your next turn, while Rest and Well do nothing.',
    tip: 'Keyboard shortcuts: R to roll, B to buy, and S to pass when a deed is offered.',
  },
  {
    label: 'Close the match', hint: 'Know what wins', title: 'Balance beats the clock.',
    body: 'A match ends when one solvent player remains or after round 24. The player with the highest balance takes the shared pot as an in-game score. If a player cannot cover rent or a toll, they are out; their remaining balance goes into the pot and their deeds return to the market.',
    tip: 'Refresh to reconnect from the same browser. Clearing its saved site data removes that room’s seat token.',
  },
];

export function tutorialView() {
  const node = document.createElement('div');
  node.innerHTML = `
    <div class="page-head"><span class="eyebrow">New to the table?</span><h1>Learn the loop.</h1><p class="lead">Four quick stops through setup, scoring, turns and endgame. For tile-by-tile details, open the full rulebook.</p></div>
    <section class="lesson-shell" aria-label="Forge Fair onboarding">
      <div class="lesson-tabs" role="tablist" aria-label="Tutorial steps">${LESSONS.map((lesson, i) => `<button class="lesson-tab" type="button" role="tab" id="lesson-tab-${i}" aria-controls="lesson-panel" aria-selected="${i === 0}" tabindex="${i === 0 ? '0' : '-1'}" data-lesson="${i}"><span class="lesson-num">0${i + 1}</span><span><strong>${lesson.label}</strong><small>${lesson.hint}</small></span></button>`).join('')}</div>
      <section class="lesson-panel" id="lesson-panel" role="tabpanel" aria-labelledby="lesson-tab-0" tabindex="0" aria-live="polite">
        <div class="lesson-panel-head"><span class="eyebrow" data-lesson-label>01 / SETUP</span><span class="lesson-count" data-lesson-count>STOP 01 OF 04</span></div>
        <div class="lesson-copy"><h2 data-lesson-title></h2><p data-lesson-body></p><div class="lesson-tip"><b>Table tip</b><span data-lesson-tip></span></div></div>
        <div class="lesson-panel-foot"><div class="lesson-dots" aria-label="Choose a tutorial step">${LESSONS.map((_, i) => `<button type="button" class="lesson-dot" data-dot="${i}" aria-label="Go to step ${i + 1}" aria-current="${i === 0 ? 'step' : 'false'}"></button>`).join('')}</div><div class="lesson-controls"><button class="btn ghost sm" type="button" data-prev>Back</button><button class="btn primary sm" type="button" data-next>Next step</button></div></div>
      </section>
    </section>
    <div class="learn-below"><article class="learn-card"><span class="eyebrow">Ready to play?</span><strong>Open a room or join a friend.</strong><p>Choose seats, share a link, and start once everyone is in.</p><a class="mechanic-link" href="#/play">Go to online play →</a></article><article class="learn-card"><span class="eyebrow">Need the fine print?</span><strong>Read every tile and rule.</strong><p>Prices, rent, elimination, reconnects, and more.</p><a class="mechanic-link" href="#/guide">Open the rulebook →</a></article></div>`;

  let active = 0;
  const tabButtons = [...node.querySelectorAll('[data-lesson]')];
  const show = (index, focusTab = false) => {
    active = Math.max(0, Math.min(LESSONS.length - 1, index));
    const lesson = LESSONS[active];
    node.querySelector('[data-lesson-label]').textContent = `0${active + 1} / ${['SETUP', 'SCORE', 'TURN', 'ENDGAME'][active]}`;
    node.querySelector('[data-lesson-count]').textContent = `STOP 0${active + 1} OF 04`;
    node.querySelector('[data-lesson-title]').textContent = lesson.title;
    node.querySelector('[data-lesson-body]').textContent = lesson.body;
    node.querySelector('[data-lesson-tip]').textContent = lesson.tip;
    node.querySelector('#lesson-panel').setAttribute('aria-labelledby', `lesson-tab-${active}`);
    tabButtons.forEach((button, i) => {
      button.setAttribute('aria-selected', String(i === active));
      button.tabIndex = i === active ? 0 : -1;
    });
    node.querySelectorAll('[data-dot]').forEach((button, i) => button.setAttribute('aria-current', i === active ? 'step' : 'false'));
    node.querySelector('[data-prev]').disabled = active === 0;
    node.querySelector('[data-next]').textContent = active === LESSONS.length - 1 ? 'Start a table' : 'Next step';
    if (focusTab) tabButtons[active].focus();
  };
  tabButtons.forEach((button) => button.addEventListener('click', () => show(Number(button.dataset.lesson))));
  node.querySelectorAll('[data-dot]').forEach((button) => button.addEventListener('click', () => show(Number(button.dataset.dot))));
  node.querySelector('[data-prev]').addEventListener('click', () => show(active - 1));
  node.querySelector('[data-next]').addEventListener('click', () => {
    if (active === LESSONS.length - 1) location.hash = '#/play';
    else show(active + 1);
  });
  node.querySelector('[role="tablist"]').addEventListener('keydown', (event) => {
    const next = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? active + 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? active - 1 : null;
    if (next !== null) { event.preventDefault(); show((next + LESSONS.length) % LESSONS.length, true); }
  });
  show(0);
  return node;
}
