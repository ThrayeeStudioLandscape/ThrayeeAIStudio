# Thrayee AI Studio

A private workspace for Thrayee Studio landscape projects and their original photographs. Phase 1 provides account sign-in, project management, dashboard metrics, settings, and safe photo intake. Phase 2 adds an integration-ready, human-reviewed AI photo-processing workflow; a model pipeline must be configured separately before images can actually be processed.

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
- Dashboard metrics come from SQLite. Photo processing jobs are implemented in Phase 2; the general Approval Center workflow is not.
- Dashboard, Projects, Media Library, and Settings are active sections. Creative Studio, Video Studio, and Approval Center show clearly marked coming-soon states. Video uploads are not enabled.

## Phase 2 photo-processing workflow

- AI Photo Studio selects existing project originals and exposes restrained exposure, contrast, white balance, sharpness, noise-reduction, natural-colour, and 2× resolution settings.
- A user explicitly submits an analysis job. The web server preserves the original and sends a copy through an authenticated adapter to the separately deployed GPU job service. Jobs, status, retries, model details, and logs are persisted.
- The UI displays the returned analysis image and segmentation mask. A person reviews and edits the mask before requesting mask-guided cleaning. Red strokes add removal areas; green strokes mark protected areas.
- Processed results and masks are stored as distinct immutable assets. Image signatures, dimensions, aspect ratio, mask alignment, and requested output dimensions are checked before storing results. Originals remain unchanged.
- Completed images can be compared side-by-side and with a before/after slider, then approved or rejected. These decisions do not publish or export the image.
- If `GPU_SERVICE_URL`/`GPU_SERVICE_TOKEN` are absent, the page clearly reports that processing is unavailable. Submissions are marked failed, not successful, and remain retryable after configuration.
- `gpu-service/` implements a persistent local queue, authenticated job/status/log/artifact endpoints, retry handling, and an on-demand RunPod Serverless API adapter. The GPU service does not load AI models itself.
- **No object detector, SAM 2/segmentation model, inpainting model, enhancement model, model weights, or RunPod worker handler is bundled.** The configured RunPod endpoint must implement the documented `GpuPipelineInput`/`GpuPipelineOutput` contract and return validated artifacts. Until that is supplied and configured, there is no functioning AI cleaning backend.
- The worker receives the immutable source, stage, enhancement settings, protected-element list/instructions, and (for cleaning) the analysis mask plus user mask edits. Analysis must return an `analysis` image and a PNG `mask`; cleaning must return a `processed` image and the final PNG `mask`. The mask must match source pixel dimensions, analysis must preserve source aspect ratio, and the processed image must match the requested 1×/2× dimensions. The service accepts JPEG, PNG, or WebP analysis/results. See `gpu-service/runpod.ts` for the exact typed contract.
- Before enabling a worker, select exact models/checkpoints, confirm their current commercial licenses and weight terms, infrastructure requirements, data-retention/privacy terms, and test protected-landscape preservation. The worker must limit inpainting to the user's reviewed mask and must not regenerate the full photo. No model or license is represented as approved by this repository.

## Local development

Requirements: Node.js 20.19+ or 22.12+ and npm.

1. Copy `.env.example` to `.env`.
2. Set `SETUP_TOKEN` to a private random value of at least 32 characters. For example, generate one with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Never commit `.env` or share this token.
3. Install dependencies with `npm install`.
4. Run `npm run dev`. The Vite interface is available at `http://127.0.0.1:5173`; its `/api` requests are proxied to the local Express server.
5. On first run, create the administrator using the `SETUP_TOKEN`, a valid email address, and a password of at least 12 characters. First-run setup locks after the first account is created.
6. Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`.
7. For a production-style local run, set `NODE_ENV=production`, build with `npm run build`, then start with `npm start`. The API serves the built interface on `PORT` (3001 by default).
8. To run the separate job service locally, configure `GPU_SERVICE_TOKEN` (at least 32 characters), set `GPU_SERVICE_URL` to its URL, and run `npm run start:gpu` in a separate process after building. Set `RUNPOD_API_KEY` and `RUNPOD_ENDPOINT_ID` only when a compatible RunPod endpoint/worker has been deployed. Do not start a GPU job service on a Hostinger plan that cannot run persistent background processes.

SQLite migrations run automatically in version order at startup. Schema definitions are in `migrations/001_initial.sql`, `migrations/002_phase1_foundation.sql`, and `migrations/003_phase2_photo_processing.sql`; applied migration versions are recorded in the web database. The GPU service has its own persistent queue database and storage directory.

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
- The GPU job service is separate from the web server. Deploy it only on a host that supports a continuously running Node.js process, durable writable `GPU_DATABASE_PATH` and `GPU_STORAGE_PATH`, and outbound HTTPS to RunPod. RunPod jobs are submitted only after a user action; the exact worker/model endpoint still has to be created and validated. Configure private networking or TLS and firewall access so the service is reachable only by the web backend.
- Do not deploy the GPU queue service on Hostinger unless the selected plan explicitly supports its persistent process, queue polling, disk persistence, and required execution limits. A serverless RunPod endpoint alone does not provide the durable queue/API implemented here.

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
| `GPU_SERVICE_URL` | unset | Base URL of the separately deployed photo job service; unset means AI processing is unavailable. |
| `GPU_SERVICE_TOKEN` | unset | Shared private web-to-GPU-service bearer token; at least 32 characters. |
| `GPU_SERVICE_HOST` | `0.0.0.0` | Listen interface for the standalone GPU job service. |
| `GPU_SERVICE_PORT` | `8080` | Listen port for the standalone GPU job service. |
| `GPU_DATABASE_PATH` | `./gpu-data/queue.sqlite` | Persistent SQLite queue path for the GPU job service. |
| `GPU_STORAGE_PATH` | `./gpu-storage` | Persistent private input/output storage for the GPU job service. |
| `GPU_MAX_CONCURRENT_JOBS` | `1` | Maximum active RunPod jobs polled by this service. |
| `GPU_RETRY_LIMIT` | `3` | Maximum automatic RunPod processing attempts. |
| `RUNPOD_API_KEY` | unset | Private RunPod API key used only by the GPU service. |
| `RUNPOD_ENDPOINT_ID` | unset | ID of the RunPod Serverless endpoint implementing the documented worker contract. |

## Data and security notes

- Original photos are never resized, recompressed, or overwritten. A future enhancer must write a separate derived asset.
- Signature checks, dimension parsing, size limits, generated storage names, duplicate checks, and server-side authorization protect the upload path. These do not replace malware scanning; add scanning before accepting untrusted public uploads.
- The API is same-origin and does not emit cross-origin access headers. Mutating API requests reject cross-site fetches and mismatched origins; do not enable wildcard CORS for authenticated endpoints.
- A confirmed pre-processing deletion removes the original file and its metadata. Files tied to a processing job cannot be deleted through the API.
- Rate limiting uses an in-process store and resets on restart. A multi-instance deployment needs a shared rate-limit store and is outside this phase.
- Back up the SQLite database using a SQLite-aware online backup method and back up `STORAGE_PATH` together. Restore both consistently to preserve media references.
- The GPU queue database and `GPU_STORAGE_PATH` also require durable backups and private access. Avoid logging or exposing the submitted base64 photo payloads.
- No AI models, RunPod endpoint, GPU service, external object storage, marketing API, or publishing integration are configured by default. AI output quality, model licensing, residency, and commercial use are not certified.

## Phase status

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Authentication, projects, dashboard, settings, and photo library | Implemented and locally verified |
| 2 | AI landscape photo cleaning and enhancement | Integration scaffold implemented; real model processing blocked on a compatible worker, model/license review, and GPU-service deployment |
| 3 | Marketing creative and caption generation | Not started |
| 4 | Video editing and image-to-video generation | Not started |
| 5 | Human review, approval, and export | Not started |

Outstanding before production: confirm the selected Hostinger plan supports a persistent single-instance Node.js process and writable durable storage; configure HTTPS, trusted proxy hops, backups, and malware scanning. Authentication rate limits remain per-process, and a multi-instance deployment needs shared session-adjacent operational infrastructure. Phase 2+ integrations are intentionally not represented as working features.
