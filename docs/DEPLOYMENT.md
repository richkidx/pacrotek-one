# Deployment

## Environments
Run **development**, **staging** and **production** as separate deployments, each with its own database,
`SESSION_SECRET`, document storage and `.env` or secret store. Set `DEMO_MODE=true` only on demo or staging systems.

## Docker Compose (single server)
```bash
cp .env.example .env   # set SESSION_SECRET, MFA_REQUIRED_ROLES, BOOTSTRAP_ADMIN_*, POSTGRES_PASSWORD
```
```bash
docker compose up -d --build
```
Services:
- `db`: PostgreSQL 16 with a persistent volume.
- `migrate`: runs `prisma migrate deploy` and then `scripts/bootstrap.ts`. Bootstrap creates roles and permissions, then either the first administrator (from `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`) or, if `DEMO_MODE=true`, the demo data.
- `app`: the Next.js standalone server on port 3000, running as a non-root user, with a health check at `/api/health`.
- `worker`: background jobs (Refrens pushes, daily scans).

Put a TLS-terminating reverse proxy (Caddy, nginx, Traefik or a cloud load balancer) in front of `app`.

> The Dockerfile and compose file were written for this release but **could not be built in the development
> sandbox** (Docker Hub rate limit). Run `docker compose build` once in your CI or on your server and check it
> before relying on it.

## Without Docker
```bash
npm ci
```
```bash
npm run db:migrate
```
```bash
npx tsx scripts/bootstrap.ts
```
```bash
npm run build
```
```bash
npm start            # node .next/standalone/server.js (PORT, HOSTNAME)
```
```bash
npm run worker       # separate process (systemd, pm2 or similar)
```
The standalone server does not read `.env`, so provide the environment variables through your process manager.

## Database migrations
- Create migrations in development with `npm run db:migrate:dev`, and commit `prisma/migrations`.
- Apply them in staging or production with `npm run db:migrate` (`prisma migrate deploy`). It is non-interactive and only applies migrations that are not yet applied.
- `npm run db:reset` **deletes all data**. Use it only for demo or development databases.

## Backups
- PostgreSQL: daily `pg_dump -Fc`, plus point-in-time recovery if you use a managed service. Test restores every quarter.
- Documents: back up the `documents` volume (or the S3 bucket) on the same schedule.

## Upgrades
1. Back up.
2. Deploy the new image.
3. The `migrate` service applies new migrations.
4. `app` and `worker` restart.

Background jobs are idempotent, so restarting the worker is safe.
