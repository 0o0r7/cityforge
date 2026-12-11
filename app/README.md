# Forge Fair

Forge Fair is a 16-tile property game for two to four players on separate devices. The shared rules run in browsers and an authoritative room service; no real money, token, wallet, or payout is involved.

## Local development

Requirements: Node.js 22 or newer and npm. No Cloudflare account is needed for local testing.

```sh
npm install
npm test
npm run build
```

For the full local multiplayer runtime, use two terminals from this `app/` directory:

```sh
# Terminal 1: run the Worker and SQLite-backed Durable Object locally
npm run dev:worker

# Terminal 2: build the static client against the local Worker, then serve it
FORGE_API_BASE=http://127.0.0.1:8787 npm run build
npm run dev:front
```

Open `http://127.0.0.1:8788`. Open a second browser profile/device or private window to test an invite link. Local Durable Object data is stored by Wrangler under `.wrangler/` and is not production data. `npm run build` writes `dist/`, which is ignored by git.

The browser client normally uses the same origin as the API. For separate frontend and Worker hosts, the Pages build must set `FORGE_API_BASE` to the Worker URL, and the Worker must set `FRONTEND_ORIGIN` to the exact public Pages origin. Do not include secrets in frontend build variables; all browser configuration is public.

The live sample is [forge-fair.pages.dev](https://forge-fair.pages.dev/) with its room API at [forge-fair-rooms.0o0r7-web3.workers.dev](https://forge-fair-rooms.0o0r7-web3.workers.dev/health). Build for that deployment with `FORGE_API_BASE=https://forge-fair-rooms.0o0r7-web3.workers.dev npm run build`; deploy the Worker with `npx wrangler deploy` and the static output with `npx wrangler pages deploy dist --project-name forge-fair`. The Pages origin is declared as `FRONTEND_ORIGIN` in `wrangler.toml` so Worker deployments keep CORS aligned.

## Architecture and game flow

- `public/` is the static browser app; it can be served by Cloudflare Pages or any static host.
- `worker/src/index.js` routes room creation, public snapshots, joins, and seat-authenticated actions to one Durable Object per room.
- The Durable Object stores the room state and expiry alarm, validates each move against the shared engine, and broadcasts snapshots over WebSockets. A reconnect fetches the persisted room and uses a seat token stored in that browser.
- Rooms are random 24-hex-character IDs and expire after seven days without activity. Capacity is 2–4; the creator occupies the first seat and the game starts when all seats join.
- `src/engine/` contains deterministic rules and dice. Once settled, the room reveals the seed; the UI checks its SHA-256 commitment and compares logged dice with the deterministic sequence. Players still trust the service operator to run rooms honestly.
- `#/watch` runs the bot demo locally in the browser using the same engine; it does not create a server room.

## Verification status

- The automated suite contains 24 tests, including room creation and joining coverage; `npm test` passes. `npm run build` also completes successfully.
- One public Solo run reached round 13 and settlement. The browser checked all 24 recorded dice rolls against the published seed commitment.
- The room integration tests cover creating and joining a room, but no public match between two human players has been run or verified. Do not treat integration coverage as a completed public multiplayer match.
- The live build renders in 2D and does not load Three.js/WebGL. Three.js source remains in the repository but is not part of the live build.

## Cloudflare Free-tier guardrails and trade-offs

The live sample uses static Pages assets, a Worker, and SQLite-backed Durable Objects. Cloudflare's documented Free quotas include 100,000 Worker requests per day; Durable Objects also have daily request and compute quotas, plus limits on SQLite reads, writes, and stored data. Reaching a Free quota causes requests/operations to fail until reset rather than automatically charging overage. The game can therefore be unavailable temporarily after a quota is exhausted.

A strict zero-charge requirement means keeping the account on the Free plan and not enabling paid Workers/other products. Do not rely on a Workers spending limit as a hard cap: it is not a guaranteed maximum bill and does not cover every product. Static assets are the lowest-risk part; multiplayer rooms necessarily use server-side coordination and persistence. The deployment uses Free-compatible resources; no paid feature or billing setting was enabled or changed. Available API permissions did not allow verification of the account's plan, so confirm it in Cloudflare before treating this as a guaranteed zero-charge setup.

The service is authoritative: it checks turns and legal moves, but players trust the service operator to run rooms honestly. Room IDs are shareable and public snapshots are readable by anyone with the ID; seat tokens authorize moves and are kept in browser storage. If browser storage is cleared, that seat cannot be recovered. There is no moderation, chat, account recovery, or abuse/rate-limit system in the current sample. Anyone can create rooms, and abuse may exhaust the Free quota and interrupt play, though Free limits do not automatically convert into paid overage.

## Routes

- `#/` — city-exchange landing page and board preview.
- `#/play` — create or join a remote room; invite URLs use `#/play?room=<id>`.
- `#/tutorial` — four-step onboarding for rooms, credits, turns and endgame.
- `#/guide` — full tile reference and rulebook.
- `#/watch` — local bot match.
- `#/privacy` — current-preview data summary; it is not the final legal policy and must be completed before public launch.

The interface uses a responsive after-hours city-exchange direction: forged-metal surfaces, a live board preview, readable table status, and consistent room/game HUD components. It is built with local CSS and SVG; no paid visual assets or external font service are required.

## API

- `GET /api/board` — board tile data.
- `POST /api/rooms` with `{ "players": 2..4, "name": "Host" }` — create a room and receive the creator's seat token.
- `GET /api/rooms/:id` — public room snapshot (never returns seat tokens).
- `POST /api/rooms/:id/join` with `{ "name": "Guest" }` — take the next open seat while the room is waiting.
- `POST /api/rooms/:id/action` with `{ "type": "roll" | "buy" | "skip" }` and `Authorization: Bearer <seat-token>` — validate and apply a move.
- `GET /api/rooms/:id/socket` — room snapshot stream; a seat token may be passed as the `seat.<token>` WebSocket subprotocol.
- `GET /health` — Worker health check.

## Source links for platform limits

- [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- [Durable Objects WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)
- [Pages limits](https://developers.cloudflare.com/pages/platform/limits/)
