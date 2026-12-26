# Thrayee AI Studio

A private workspace for Thrayee Studio landscape projects and their original photographs. Phase 1 provides account sign-in, project management, dashboard metrics, settings, and safe photo intake. AI processing and marketing workflows remain explicit future phases.

## Stack and deployment

This repository already contained a TypeScript/React 18 + Vite frontend, an Express 5 API, and SQLite (`better-sqlite3`). Phase 1 extends those existing choices rather than adding a second backend or database. It is suitable for a **single-instance Hostinger Node.js/VPS deployment with persistent, writable local storage**.

No Hostinger account, plan, reverse-proxy topology, or storage guarantees were provided. Confirm that the selected plan preserves the SQLite database and media files across application restarts and deployments. Plans with ephemeral filesystems, multiple app instances, or request limits below the configured upload size are not supported as-is; those require a durable database/file-storage deployment change before production.

## Phase 1 functionality

- One-time administrator setup protected by a private `SETUP_TOKEN`; sign-in, sign-out, account profile, and password change.
- Passwords use salted scrypt hashes. Session IDs are random, held in `HttpOnly; SameSite=Lax` cookies, stored as hashes in SQLite, expire after seven days, and are revoked on sign-out or password change.
- Login and setup endpoints have per-process rate limits. Authenticated mutations validate their browser origin.
- Create, edit, search, filter, archive, and restore landscape projects. Project details include optional client name, Hyderabad-default location, all requested categories, description, status, timestamps, and a selectable cover photo.
- Select or drag and drop multiple photos at once (up to 30 total per project). Each image uploads independently with its own progress, success/failure state, and retry action, so one failed image does not discard successful uploads. JPEG, PNG, and WebP are accepted; the default per-image limit is 25 MB (`MAX_UPLOAD_BYTES`).
- Store server-generated original filenames, detected MIME type, size, pixel dimensions, upload date, stored status, and SHA-256 checksum. Duplicate content is rejected per project. Gallery thumbnails display those originals; no image alteration or AI processing occurs.
- Media persistence uses a `StorageAdapter` interface; the included local filesystem adapter keeps originals immutable and refuses key overwrites. An object-storage implementation can replace it without changing route-level media handling.
- Delete a photo only before a processing job exists. The original is permanently removed when the user confirms deletion.
- Dashboard metrics come from SQLite. Processing jobs and approvals have schema and metric support, but their workflows are not implemented; the interface says so.
- Dashboard, Projects, Media Library, and Settings are active sections. AI Photo Studio, Creative Studio, Video Studio, and Approval Center show clearly marked coming-soon states. Video uploads are not enabled.

## Local development

Requirements: Node.js 20.19+ or 22.12+ and npm.

1. Copy `.env.example` to `.env`.
2. Set `SETUP_TOKEN` to a private random value of at least 32 characters. For example, generate one with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Never commit `.env` or share this token.
3. Install dependencies with `npm install`.
4. Run `npm run dev`. The Vite interface is available at `http://127.0.0.1:5173`; its `/api` requests are proxied to the local Express server.
5. On first run, create the administrator using the `SETUP_TOKEN`, a valid email address, and a password of at least 12 characters. First-run setup locks after the first account is created.
6. Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`.
7. For a production-style local run, set `NODE_ENV=production`, build with `npm run build`, then start with `npm start`. The API serves the built interface on `PORT` (3001 by default).

SQLite migrations run automatically in version order at startup. Schema definitions are in `migrations/001_initial.sql` and `migrations/002_phase1_foundation.sql`; applied migration versions are recorded in the database.

## Hostinger deployment checklist

- Use a Node.js/VPS offering that supports the installed Node.js version, a long-running Express process, and persistent writable directories.
- Build with `npm ci && npm run build`, then start with `npm start`. Set `NODE_ENV=production` and use the platform-provided `PORT`.
- Terminate HTTPS at the hosting proxy. Production cookies are marked `Secure`; do not serve the application over plain HTTP.
- Set absolute, persistent `DATABASE_PATH` and `STORAGE_PATH` values; production startup rejects missing or relative paths. Set `HOST=0.0.0.0` if required by the Node.js host. `HOST` is configurable. Configure `TRUST_PROXY_HOPS` only to match the actual trusted proxy chain; leave it at `0` for direct local access.
- Set `SETUP_TOKEN` securely before the first start. Complete administrator setup and then remove/rotate the token from the runtime environment; setup remains locked once an account exists.
- Ensure the Node process can write to both configured paths. Keep database and originals private and outside any public static directory.
- Confirm the host’s request-body and execution-time limits can accept image uploads (up to 25 MB each by default). Uploads are issued one at a time by the browser to provide individual progress and recoverable failures. Adjust `MAX_UPLOAD_BYTES` to a lower plan limit if necessary.
- Route the public domain through the trusted HTTPS reverse proxy to the Node process and preserve the public `Host` header for origin validation. Do not expose the Node port directly to the internet unless the host requires it; align `TRUST_PROXY_HOPS` with the actual proxy chain.
- `GET /api/health` checks the database and configured storage adapter. Configure the hosting monitor to use this endpoint.
- This is a single-instance SQLite deployment. Do not mount the same SQLite file across multiple app instances or network filesystems. If the chosen Hostinger plan cannot guarantee a durable local volume, deployment is blocked until a durable database and media store are selected.

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3001` | Express listen port; Hostinger may provide this. |
| `HOST` | `127.0.0.1` locally, `0.0.0.0` in production | Network interface. |
| `DATABASE_PATH` | `./data/studio.sqlite` | Writable SQLite database path. |
| `STORAGE_PATH` | `./storage` | Private directory for immutable original files. |
| `MAX_UPLOAD_BYTES` | `26214400` | Maximum size of each image in bytes. |
| `TRUST_PROXY_HOPS` | `0` | Number of trusted reverse proxies. Configure from the host topology. |
| `SETUP_TOKEN` | unset | Required only to bootstrap the first administrator; minimum 32 characters. |

## Data and security notes

- Original photos are never resized, recompressed, or overwritten. A future enhancer must write a separate derived asset.
- Signature checks, dimension parsing, size limits, generated storage names, duplicate checks, and server-side authorization protect the upload path. These do not replace malware scanning; add scanning before accepting untrusted public uploads.
- The API is same-origin and does not emit cross-origin access headers. Mutating API requests reject cross-site fetches and mismatched origins; do not enable wildcard CORS for authenticated endpoints.
- A confirmed pre-processing deletion removes the original file and its metadata. Files tied to a processing job cannot be deleted through the API.
- Rate limiting uses an in-process store and resets on restart. A multi-instance deployment needs a shared rate-limit store and is outside this phase.
- Back up the SQLite database using a SQLite-aware online backup method and back up `STORAGE_PATH` together. Restore both consistently to preserve media references.
- No AI provider, GPU, external storage service, marketing API, or publishing integration is configured.

## Phase status

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Authentication, projects, dashboard, settings, and photo library | Implemented and locally verified |
| 2 | AI landscape photo cleaning and enhancement | Not started |
| 3 | Marketing creative and caption generation | Not started |
| 4 | Video editing and image-to-video generation | Not started |
| 5 | Human review, approval, and export | Not started |

Outstanding before production: confirm the selected Hostinger plan supports a persistent single-instance Node.js process and writable durable storage; configure HTTPS, trusted proxy hops, backups, and malware scanning. Authentication rate limits remain per-process, and a multi-instance deployment needs shared session-adjacent operational infrastructure. Phase 2+ integrations are intentionally not represented as working features.
