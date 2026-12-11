<p align="center">
  <img src="docs/assets/banner.svg" alt="Forge Fair — 2D remote multiplayer property game" width="100%">
</p>

<p align="center">
  <a href="https://forge-fair.pages.dev/"><b>Play Forge Fair</b></a> ·
  <a href="https://forge-fair-rooms.0o0r7-web3.workers.dev/health">Worker health</a> ·
  <a href="app/README.md">Architecture and local setup</a> ·
  <a href="https://github.com/0o0r7/cityforge">Source repository</a>
</p>

<p align="center">
  <img alt="2D browser game" src="https://img.shields.io/badge/game-2D%20browser%20app-ff9f45?style=flat-square">
  <img alt="Cloudflare Pages and Workers" src="https://img.shields.io/badge/deployment-Cloudflare%20Pages%20%2B%20Workers-f4c65a?style=flat-square">
  <img alt="No real money" src="https://img.shields.io/badge/play-virtual%20credits%20only-7dd3a0?style=flat-square">
</p>

# Forge Fair

Forge Fair is a 2D, 16-tile property game with remote rooms for two to four seats. Players use non-monetary virtual credits; the app has no wallet, token, cash wager, or real-money payout.

The live browser client is served by Cloudflare Pages. A Cloudflare Worker routes room requests to SQLite-backed Durable Objects, which persist room state, validate moves, and broadcast updates over WebSockets. At settlement, the browser checks the published seed commitment and compares the recorded dice with the deterministic sequence. This is a consistency check—not a zero-knowledge proof or a guarantee against the service operator.

## Current build and verification

- **Live game:** [forge-fair.pages.dev](https://forge-fair.pages.dev/)
- **Room API health:** [forge-fair-rooms.0o0r7-web3.workers.dev/health](https://forge-fair-rooms.0o0r7-web3.workers.dev/health)
- **Automated checks:** 24 tests pass, and the production build completes successfully.
- **Observed live run:** one public Solo game reached round 13 and settlement; the browser verified all 24 recorded dice rolls against the published commitment.
- **Remote-room coverage:** automated integration tests cover room creation and joining. A public match between two human players has **not** been run or verified, so this repository does not claim that result.
- **Rendering:** the live build is 2D and does not load Three.js/WebGL. Some Three.js source remains in the repository but is not part of the live build.

The deployment uses Cloudflare Pages, a Worker, and SQLite-backed Durable Objects. See [`app/README.md`](app/README.md) for the architecture, local commands, API, and Cloudflare Free-tier caveats. The account's exact billing-plan state was not independently verified; do not interpret the presence of Free-compatible configuration as a guarantee about account billing.

## Run locally

Requirements: Node.js 22 or newer and npm.

```sh
cd app
npm install
npm test
npm run build
```

For local Worker-backed room testing, use the two-terminal setup in [`app/README.md`](app/README.md). The live game is a demo deployment; it has no moderation, account recovery, chat, or abuse/rate-limit system. Public room snapshots can be read by anyone who has the room ID, and clearing a browser's storage can make its seat token unrecoverable.

## Repository map

```text
app/                  current browser game, Worker, Durable Object, engine and tests
  public/              static 2D client
  worker/               room API and Durable Object implementation
audit/                 archived planning and submission material; not current product claims
docs/                  current deployment notes and assets
  assets/               repository banner and social preview
tools/                 audit helpers
```

Historical zkVerify, Groth16, and Azure plans are retained only as archives. They do not describe the current live deployment; see the archive notices in `audit/` and `docs/AZURE-SETUP.md`.
