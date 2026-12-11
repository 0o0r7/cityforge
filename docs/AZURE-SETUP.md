# Archived: Azure deployment notes

> **Not current deployment guidance.** The Azure commands and service references previously in this file described an earlier Forge Fair build. Do not use them to deploy the current game, and do not treat the old Azure hostname as live.

## Current deployment

Forge Fair's current public client is served at [forge-fair.pages.dev](https://forge-fair.pages.dev/). Its room API runs on a Cloudflare Worker and stores room data in SQLite-backed Durable Objects. See [`app/README.md`](../app/README.md) for the architecture and local development steps.

- Live app: <https://forge-fair.pages.dev/>
- Worker health: <https://forge-fair-rooms.0o0r7-web3.workers.dev/health>
- Cloudflare account plan and billing state were not independently verified as part of this documentation update. The app README describes the Free-tier quotas and their availability risks.

No Azure resources, DNS records, paid services, or billing settings were changed as part of the documentation update.
