# Thrayee AI Studio

A private workspace for Thrayee Studio landscape projects and their original photographs. Phase 1 provides account sign-in, project management, dashboard metrics, settings, and safe photo intake. Phase 2 adds an integration-ready, human-reviewed AI photo-processing workflow; a model pipeline must be configured separately before images can actually be processed.

## Stack and deployment

This repository already contained a TypeScript/React 18 + Vite frontend, an Express 5 API, and SQLite (`better-sqlite3`). Phase 1 extends those existing choices rather than adding a second backend or database. It is suitable for a **single-instance Hostinger Node.js/VPS deployment with persistent, writable local storage**.

No Hostinger account, plan, reverse-proxy topology, or storage guarantees were provided. Confirm that the selected plan preserves the SQLite database and media files across application restarts and deployments. Plans with ephemeral filesystems, multiple app instances, or request limits below the configured upload size are not supported as-is; those require a durable database/file-storage deployment change before production.

## Temporary database-free mode

`DATABASE_MODE=disabled` (the default) skips importing and initializing SQLite, does not create an account or sample data, and serves a status page instead of the workspace. Authentication and every API that reads or writes saved records return `503`; no data is kept in memory. Configure a supported database before enabling saved workspace features. For local SQLite development only, set `DATABASE_MODE=sqlite` and `DATABASE_PATH`.

## Phase 1 functionality

- One-time administrator setup protected by a private `SETUP_TOKEN`; sign-in, sign-out, account profile, and password change.
- Passwords use salted scrypt hashes. Session IDs are random, held in `HttpOnly; SameSite=Lax` cookies, stored as hashes in SQLite, expire after seven days, and are revoked on sign-out or password change.
- Login and setup endpoints have per-process rate limits. Authenticated mutations validate their browser origin.
- Create, edit, search, filter, archive, and restore landscape projects. Project details include optional client name, Hyderabad-default location, all requested categories, description, status, timestamps, and a selectable cover photo.
- Select or drag and drop multiple photos at once (up to 30 total per project). Each image uploads independently with its own progress, success/failure state, and retry action, so one failed image does not discard successful uploads. JPEG, PNG, and WebP are accepted; the default per-image limit is 25 MB (`MAX_UPLOAD_BYTES`).
- Store server-generated original filenames, detected MIME type, size, pixel dimensions, upload date, stored status, and SHA-256 checksum. Duplicate content is rejected per project. Gallery thumbnails display those originals; no image alteration or AI processing occurs.
- Media persistence uses a `StorageAdapter` interface; the included local filesystem adapter keeps originals immutable and refuses key overwrites. An object-storage implementation can replace it without changing route-level media handling.
- Delete a photo only before a processing job exists. The original is permanently removed when the user confirms deletion.
- Dashboard metrics come from SQLite. The dashboard, Projects, Media Library, Settings, AI Photo Studio, Creative Studio, Video Studio, and Approval Center are active sections.

## Phase 2 photo-processing workflow

- AI Photo Studio selects existing project originals and exposes restrained exposure, contrast, white balance, sharpness, noise-reduction, natural-colour, and 2× resolution settings.
- A user explicitly submits an analysis job. The web server preserves the original and sends a copy through an authenticated adapter to the separately deployed GPU job service. Jobs, status, retries, model details, and logs are persisted.
- The UI displays the returned analysis image and segmentation mask. A person reviews and edits the mask before requesting mask-guided cleaning. Red strokes add removal areas; green strokes mark protected areas.
- Processed results and masks are stored as distinct immutable assets. Image signatures, dimensions, aspect ratio, mask alignment, and requested output dimensions are checked before storing results. Originals remain unchanged.
- Completed images can be compared side-by-side and with a before/after slider, then approved or rejected. The decision is also recorded against that exact immutable output version in the central Approval Center; neither action publishes anything.
- If `GPU_SERVICE_URL`/`GPU_SERVICE_TOKEN` are absent, the page clearly reports that processing is unavailable. Submissions are marked failed, not successful, and remain retryable after configuration.
- `gpu-service/` implements a persistent local queue, authenticated job/status/log/artifact endpoints, retry handling, and an on-demand RunPod Serverless API adapter. The GPU service does not load AI models itself.
- Worker tokens are validated by the service factories as well as the production entry points. Duplicate GPU job IDs are accepted only for the same normalized payload, and provider submission failures count toward the bounded attempt limit. Queued and running jobs are restored from the persistent database after restart.
- **No object detector, SAM 2/segmentation model, inpainting model, enhancement model, model weights, or RunPod worker handler is bundled.** The configured RunPod endpoint must implement the documented `GpuPipelineInput`/`GpuPipelineOutput` contract and return validated artifacts. Until that is supplied and configured, there is no functioning AI cleaning backend.
- The worker receives the immutable source, stage, enhancement settings, protected-element list/instructions, and (for cleaning) the analysis mask plus user mask edits. Analysis must return an `analysis` image and a PNG `mask`; cleaning must return a `processed` image and the final PNG `mask`. The mask must match source pixel dimensions, analysis must preserve source aspect ratio, and the processed image must match the requested 1×/2× dimensions. The service accepts JPEG, PNG, or WebP analysis/results. See `gpu-service/runpod.ts` for the exact typed contract.
- Before enabling a worker, select exact models/checkpoints, confirm their current commercial licenses and weight terms, infrastructure requirements, data-retention/privacy terms, and test protected-landscape preservation. The worker must limit inpainting to the user's reviewed mask and must not regenerate the full photo. No model or license is represented as approved by this repository.

## Phase 3 Creative Studio

- Brand settings start with the supplied identity: exact name `Thrayee Studio`, `+91 96769 43498`, `shruthi@thrayeestudio.in`, `https://thrayeestudio.in`, and Hyderabad, India. The brand name is fixed. Users can update visual preferences, CTA, and contact values; the defaults remain the provided official information.
- Upload the official logo as PNG, JPEG, or WebP (5 MB maximum). The server checks its file signature and dimensions, stores the original immutable bytes in private storage, and only scales it proportionally when composing a new export.
- Campaign photographs default to completed, approved photo-processing results. Users can explicitly enable original, unapproved project photos; before-and-after creatives require an approved processed image and use its unchanged source as the before image.
- Built-in templates cover Instagram portrait 4:5, Story/Reels cover 9:16, square 1:1, YouTube thumbnail 16:9, YouTube community 1:1, multi-image carousel, and before-and-after. Users can save reusable layout templates.
- The canvas editor adds a headline, CTA, brand identity, and contact details, supports headline dragging/resizing and alignment, previews multiple selected images one slide at a time, and saves each exported PNG as a separate immutable reviewable asset version. It never changes the selected source or logo, and never publishes to a social platform.
- Campaigns are stored with their linked project, platform/format, selected image references, copy fields, layout, template, and draft/ready/exported/archived status. A revision snapshot is bound to each export; changing campaign copy/layout invalidates that creative as the current package version without erasing its review history.
- AI copy is generated through a replaceable server-side `TextGenerationProvider`. The included adapter uses an OpenAI-compatible chat-completions endpoint configured by `TEXT_GENERATION_URL`, `TEXT_GENERATION_API_KEY`, and `TEXT_GENERATION_MODEL`. Credentials stay on the server. Without all three values, the UI clearly reports that AI generation is unavailable while manual writing, campaign saving, and PNG export remain usable.
- The generator receives project description/location/category and configured brand details, with instructions not to invent missing facts or contact details. Review generated copy before use; model output is not independently verified.

## Phase 4 Video Studio

- Upload MP4, MOV, WebM, and 3GP clips (up to 10 files per request and 30 clips per project) and MP3, M4A, AAC, WAV, OGG, FLAC, or WebM background audio. The default per-file limit is 250 MiB (`MAX_VIDEO_UPLOAD_BYTES`). Signatures are checked, SHA-256 duplicates are rejected per project, and the source bytes are stored as immutable originals.
- Arrange and trim up to eight video/photo segments, add transitions, restrained exposure/contrast/saturation changes, optional stabilization, text and the already-uploaded official logo, and background audio. Photo slides use an approved processed image by default; selecting unapproved originals requires explicit opt-in. The FFmpeg output is a separate MP4 at Reels/Shorts 9:16, YouTube 16:9, or square 1:1.
- Web/API job records, worker queue, progress, retry attempts, logs, result storage keys, model information, and human review status are persisted. Only a user action submits a render/generation job. Generated videos and renders remain private; the application does not publish to social platforms.
- Rendering runs in the separate `video-service/` process/container, not inside the Hostinger web request process. The web and worker must see the **same durable local storage directory** at the same mounted path. The default `StorageAdapter` is local-filesystem-only; S3/object storage is not implemented. Deploy one web instance and one video-worker process/container with private network access, persistent writable volumes, adequate CPU/RAM/disk, and a queue database volume. Do not expose port 8090 publicly.
- The worker rejects output paths that collide with clip, audio, logo, or source-image paths. Duplicate submissions must match the stored request. On restart, image-to-video jobs with a saved remote ID resume polling that attempt; interrupted renders consume another attempt and fail once the configured retry limit is exhausted.
- Build and start the worker with `npm ci && npm run build && npm run start:video`, or build the supplied `video-service/Dockerfile`. The image installs FFmpeg, ffprobe, and DejaVu fonts, and runs as the non-root `node` user. Configure its persistent `VIDEO_DATABASE_PATH`, `VIDEO_STORAGE_PATH`, and shared `VIDEO_SERVICE_TOKEN`; provide the shared media mount with permissions for the container's node user. The web service sets `VIDEO_SERVICE_URL` to the worker's private HTTPS URL and the same token. For local-only development HTTP is allowed for `localhost`.
- Rendering is disabled with an explicit worker status if the worker URL/token is absent or FFmpeg/ffprobe is unavailable. The worker limits each render to 8 segments, 180 seconds total, 1-hour/8K source videos, a 50-million-pixel image decoder limit, a 40-minute FFmpeg process timeout, and a 120 MiB output. Worker concurrency defaults to one. The worker must be isolated from unrelated workloads; FFmpeg parses untrusted media.
- AI image-to-video is optional and disabled until `VIDEO_RUNPOD_API_KEY` and `VIDEO_RUNPOD_ENDPOINT_ID` are configured **on the video worker**. The RunPod endpoint is expected to implement the typed base64 request/response contract in `video-service/runpod.ts`; this repository does not include that endpoint handler or download model weights. Generation is rate-limited to five submissions per account per hour in the web process. RunPod jobs are only started by explicit user submission, and provider retry policy/credits must be reviewed before enabling it.
- The default model identifier is `Wan2.2-TI2V-5B`. The official [Wan2.2 project](https://github.com/Wan-Video/Wan2.2) and [TI2V-5B model card](https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B-Diffusers) list Apache-2.0 licensing; their current documentation describes 720p inference and at least 24 GB VRAM (80 GB recommended for faster inference). Verify current model/weight terms, endpoint compatibility, privacy/data retention, hardware, and commercial use before deployment. Model licensing is not legal advice.
- Generative video can change building geometry, boundaries, paving, planting, or water features. Prompts request conservative motion but exact preservation is not guaranteed. Every result is labeled for human review; approve/reject decisions are recorded and do not publish anything.
- Clip audio is not currently mixed into the final render; when a background-music track is selected, it is the render's only audio track. Subtitle tracks, voiceover editing, pause detection, and automated publishing are not implemented.

## Phase 5 Approval Center and delivery workflow

- The central Approval Center merges original photos, completed photo-cleaning outputs, saved creative PNGs, and completed video outputs into the same owner-scoped review queue. Failed photo/video jobs appear separately and can be retried; absent providers remain explicit failures rather than success-shaped states.
- Every review is bound to an immutable asset version. Approve, reject, request changes (with a required comment), and general comments are timestamped and audited. Review history shows older versions; an old/superseded asset cannot be re-approved or downloaded as current. A regeneration creates a new pending version and does not mutate prior files. Campaign exports are revision-bound, so a later campaign edit excludes old exports from current packages.
- Original uploads receive their own review records. Project workflow status is tracked separately from the existing project lifecycle status: Draft, Uploaded, Processing, Ready for review, Changes requested, Approved, Exported, or Published. This MVP never sets Published because no publication is confirmed or connected.
- The project activity timeline combines existing project/media events with photo/video processing, review comments and decisions, creative exports, and completed package exports.
- Creative Studio uploads its rendered PNGs to private storage as immutable artifacts (40 MiB maximum per creative export). The original image and logo remain unmodified. Download individual approved versions from the review card, select multiple approved versions for a ZIP, or export the project's full current-approved package.
- The package contains only current approved versions, safe unique filenames, `export-metadata.json`, and available campaign copy/hashtags for approved current creative exports. It includes the official stored logo in full-project packages. If both the original and its processed version are separately approved and selected, the ZIP also includes a before/after pair under `approved/before-after/`. Rejected, pending, stale, and superseded versions are excluded. Export downloads do not publish content.
- Browser-origin validation applies to safe and mutating API methods. The application records package-export workflow state and audit events through POST exports; the legacy GET package route remains read-only.
- Photo/video job status GET endpoints only return locally persisted state. The browser uses authenticated POST refresh endpoints when it needs to synchronize the separate worker's latest status.
- Publishing providers, automated/scheduled publication, cross-user administrator review, social account connections, and publishing confirmation are not implemented. Direct publication remains disabled; use downloaded publishing-ready files and copy manually.
- Migration `006_phase5_approval_workflow.sql` adds the project workflow status, campaign revision snapshots, creative export records, exact-version review records/comments, video workflow keys, and backfills eligible existing project media/results. Migrations continue to apply automatically at web startup.
- The deployment still requires durable SQLite and private persistent media storage. ZIP output is streamed by the web process; configure the reverse proxy for long downloads and the supported maximum request body for creative PNG uploads. The current local storage adapter is single-instance/shared-volume only; no S3-compatible storage, malware scanning, or at-rest encryption is included.

## Local development

Requirements: Node.js 20.19+ or 22.12+ and npm.

1. Copy `.env.example` to `.env`.
2. Set `SETUP_TOKEN` to a private random value of at least 32 characters. For example, generate one with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Never commit `.env` or share this token.
3. Install dependencies with `npm install`.
4. Run `npm run dev`. The Vite interface is available at `http://127.0.0.1:5173`; its `/api` requests are proxied to the local Express server.
5. On first run, create the administrator using the `SETUP_TOKEN`, a valid email address, and a password of at least 12 characters. First-run setup locks after the first account is created.
6. Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`.
7. GitHub Actions runs the same checks after `npm ci` on pushes and pull requests using Node.js 22.
8. For a production-style local run, set `NODE_ENV=production`, build with `npm run build`, then start with `npm start`. The API serves the built interface on `PORT` (3001 by default).
9. To run the separate job service locally, configure `GPU_SERVICE_TOKEN` (at least 32 characters), set `GPU_SERVICE_URL` to its URL, and run `npm run start:gpu` in a separate process after building. Set `RUNPOD_API_KEY` and `RUNPOD_ENDPOINT_ID` only when a compatible RunPod endpoint/worker has been deployed. Do not start a GPU job service on a Hostinger plan that cannot run persistent background processes.
10. To enable AI copy, set `TEXT_GENERATION_URL`, `TEXT_GENERATION_API_KEY`, and `TEXT_GENERATION_MODEL` in the server environment. The URL must be a complete OpenAI-compatible chat-completions endpoint; HTTPS is required except for localhost during development. Do not put these values in Vite/client variables.
11. To enable video rendering locally, run a separate video worker with FFmpeg/ffprobe available, a persistent `VIDEO_DATABASE_PATH`, and `VIDEO_STORAGE_PATH` pointing to the same directory used by the web app. Configure `VIDEO_SERVICE_URL`, `VIDEO_SERVICE_TOKEN` (at least 32 characters), and `MAX_VIDEO_UPLOAD_BYTES` on the web service. Run `npm run start:video` in the worker process. Set `VIDEO_RUNPOD_API_KEY` and `VIDEO_RUNPOD_ENDPOINT_ID` only after deploying and verifying a compatible endpoint. Otherwise Video Studio honestly reports that rendering/generation is unavailable.

SQLite migrations run automatically in version order at startup. Schema definitions are in `migrations/001_initial.sql` through `migrations/006_phase5_approval_workflow.sql`; applied migration versions are recorded in the web database. The GPU service has its own persistent queue database and storage directory.

## Hostinger deployment checklist

- Use a Node.js/VPS offering that supports the installed Node.js version, a long-running Express process, and persistent writable directories.
- Build with `npm ci && npm run build`, then start with `npm start`. Set `NODE_ENV=production` and use the platform-provided `PORT`.
- Terminate HTTPS at the hosting proxy. Production cookies are marked `Secure`; do not serve the application over plain HTTP.
- Set absolute, persistent `DATABASE_PATH` and `STORAGE_PATH` values; production startup rejects missing or relative paths. Set `HOST=0.0.0.0` if required by the Node.js host. `HOST` is configurable. Configure `TRUST_PROXY_HOPS` only to match the actual trusted proxy chain; leave it at `0` for direct local access.
- Set `SETUP_TOKEN` securely before the first start. Complete administrator setup and then remove/rotate the token from the runtime environment; setup remains locked once an account exists.
- Ensure the Node process can write to both configured paths. Keep database and originals private and outside any public static directory.
- Confirm the host’s request-body and execution-time limits can accept image uploads (up to 25 MB each by default). Uploads are issued one at a time by the browser to provide individual progress and recoverable failures. Adjust `MAX_UPLOAD_BYTES` to a lower plan limit if necessary.
- If enabling video uploads, also set the proxy/server request-body limit and request timeout to support `MAX_VIDEO_UPLOAD_BYTES` (250 MiB each by default); reduce the application setting if the chosen plan has lower limits. Video rendering itself stays on the separate worker.
- Route the public domain through the trusted HTTPS reverse proxy to the Node process and preserve the public `Host` header for origin validation. Do not expose the Node port directly to the internet unless the host requires it; align `TRUST_PROXY_HOPS` with the actual proxy chain.
- `GET /api/health` checks the database and configured storage adapter. Configure the hosting monitor to use this endpoint.
- This is a single-instance SQLite deployment. Do not mount the same SQLite file across multiple app instances or network filesystems. If the chosen Hostinger plan cannot guarantee a durable local volume, deployment is blocked until a durable database and media store are selected.
- The GPU job service is separate from the web server. Deploy it only on a host that supports a continuously running Node.js process, durable writable `GPU_DATABASE_PATH` and `GPU_STORAGE_PATH`, and outbound HTTPS to RunPod. RunPod jobs are submitted only after a user action; the exact worker/model endpoint still has to be created and validated. Configure private networking or TLS and firewall access so the service is reachable only by the web backend.
- Do not deploy the GPU queue service on Hostinger unless the selected plan explicitly supports its persistent process, queue polling, disk persistence, and required execution limits. A serverless RunPod endpoint alone does not provide the durable queue/API implemented here.
- Video rendering also requires a separately deployed FFmpeg worker/container with its own persistent queue (`VIDEO_DATABASE_PATH`) and the exact same durable media volume mounted at `VIDEO_STORAGE_PATH` and web `STORAGE_PATH`. Keep the worker API private behind TLS/network controls, restrict its resources, and do not assume Hostinger supports its long-running queue process. A separate RunPod endpoint alone does not provide FFmpeg rendering or the persistent worker API.
- For a containerized video worker, set `VIDEO_SERVICE_TOKEN` identically in the web/worker environments; set `VIDEO_SERVICE_URL` only in the web app. Set `VIDEO_SERVICE_HOST`, `VIDEO_SERVICE_PORT`, `VIDEO_DATABASE_PATH`, `VIDEO_STORAGE_PATH`, `VIDEO_MAX_CONCURRENT_JOBS`, and `VIDEO_RETRY_LIMIT` on the worker. The supplied Dockerfile runs as UID `node`; make the mounted queue/storage volumes writable by that UID. Do not publish the worker's API port to the public internet.
- Configure `VIDEO_RUNPOD_API_KEY`, `VIDEO_RUNPOD_ENDPOINT_ID`, and optionally `VIDEO_GENERATION_MODEL` only on the video worker to enable image-to-video. Verify the RunPod handler matches the adapter contract, respects the bounded 120 MiB MP4 result, and uses an appropriately isolated GPU with sufficient memory. Video generation may incur GPU charges; user submissions are rate limited but still require billing/credit controls at the provider.
- AI copy uses outbound HTTPS from the backend to the configured text endpoint. Confirm the provider's privacy/data-retention terms before sending project descriptions. Configure credentials only in the private server environment.

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3001` | Express listen port; Hostinger may provide this. |
| `HOST` | `127.0.0.1` locally, `0.0.0.0` in production | Network interface. |
| `DATABASE_PATH` | `./data/studio.sqlite` | Writable SQLite database path. |
| `STORAGE_PATH` | `./storage` | Private directory for immutable original files. |
| `MAX_UPLOAD_BYTES` | `26214400` | Maximum size of each image in bytes. |
| `MAX_VIDEO_UPLOAD_BYTES` | `262144000` | Maximum size of each uploaded video or audio file in bytes. |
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
| `TEXT_GENERATION_URL` | unset | Complete OpenAI-compatible chat-completions URL; server-side only. |
| `TEXT_GENERATION_API_KEY` | unset | Private bearer credential for the text provider; never sent to the browser. |
| `TEXT_GENERATION_MODEL` | unset | Model identifier expected by the configured endpoint. |
| `VIDEO_SERVICE_URL` | unset | Private base URL of the separate FFmpeg/video worker; unset means video processing is unavailable. |
| `VIDEO_SERVICE_TOKEN` | unset | Shared private web-to-video-worker bearer token; at least 32 characters. |
| `VIDEO_SERVICE_HOST` | `0.0.0.0` | Video worker listen interface. |
| `VIDEO_SERVICE_PORT` | `8090` | Video worker API port; keep private. |
| `VIDEO_DATABASE_PATH` | `./video-data/queue.sqlite` | Persistent SQLite job queue path on the video worker. |
| `VIDEO_STORAGE_PATH` | `./storage` | Video worker path to the exact shared media volume used by the web app. |
| `VIDEO_MAX_CONCURRENT_JOBS` | `1` | Maximum simultaneous FFmpeg/AI jobs per worker. |
| `VIDEO_RETRY_LIMIT` | `2` | Automatic worker retry attempts after processing failures. |
| `FFMPEG_PATH` / `FFPROBE_PATH` | `ffmpeg` / `ffprobe` | Executable paths on the video worker. |
| `VIDEO_FONT_PATH` | DejaVu Sans path | Font used for text overlays on the video worker. |
| `VIDEO_RUNPOD_API_KEY` | unset | Private RunPod API key used only by the video worker. |
| `VIDEO_RUNPOD_ENDPOINT_ID` | unset | RunPod endpoint with the custom Wan adapter contract. |
| `VIDEO_GENERATION_MODEL` | `Wan2.2-TI2V-5B` | Model identifier sent to the configured endpoint. |

## Data and security notes

- Original photos are never resized, recompressed, or overwritten. A future enhancer must write a separate derived asset.
- Signature checks, dimension parsing, size limits, generated storage names, duplicate checks, immutable storage keys, and server-side owner authorization protect the upload path. These do not replace malware scanning; add scanning before accepting untrusted public uploads.
- The API is same-origin and does not emit cross-origin access headers. Mutating API requests reject cross-site fetches and mismatched origins; do not enable wildcard CORS for authenticated endpoints.
- A confirmed pre-processing deletion removes the original file and its upload/review metadata. Files tied to a processing job cannot be deleted through the API. Archiving only hides a project and never deletes its assets.
- Rate limiting uses an in-process store and resets on restart. A multi-instance deployment needs a shared rate-limit store and is outside this phase.
- Back up the SQLite database using a SQLite-aware online backup method and back up `STORAGE_PATH` together. Restore both consistently to preserve media references.
- The GPU queue database and `GPU_STORAGE_PATH` also require durable backups and private access. Avoid logging or exposing the submitted base64 photo payloads.
- Reviews, activity, previews, individual downloads, and package export are authenticated and owner-scoped. Review comments are rendered as text, not HTML. ZIP paths are sanitized, and project exports reject every selected item that is not a current approved version.
- The brand logo, creative PNGs, processed media, and ZIP contents are private user content. Campaign text/images are not published by this application. Campaign copy in a ZIP is tied to the exact approved creative revision.
- The current `admin`/`member` role does not grant cross-owner access; this MVP remains per-account owner-scoped. At-rest encryption, malware scanning, shared rate-limit storage, remote object storage, and social-account access controls require separate deployment/engineering work.
- No AI models, RunPod endpoint, GPU service, text-generation provider, external object storage, marketing API, or social publishing integration are configured by default. AI output quality, model licensing, residency, and commercial use are not certified.

## Phase status

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Authentication, projects, dashboard, settings, and photo library | Implemented and locally verified |
| 2 | AI landscape photo cleaning and enhancement | Integration scaffold implemented; real model processing blocked on a compatible worker, model/license review, and GPU-service deployment |
| 3 | Marketing creative and caption generation | Creative editor, campaigns, brand settings, exports, and provider adapter implemented; AI copy remains disabled until configured |
| 4 | Video editing and image-to-video generation | Editor, secure uploads, FFmpeg worker queue, and RunPod adapter implemented; rendering and generation require deploying/configuring the separate services |
| 5 | Human review, approval, and export | Integrated MVP implemented and locally verified; external AI/publishing integrations remain unconfigured |

## Indicative operating cost

These are planning figures in USD, not a quotation or measured capacity guarantee. Pricing pages were checked on 2026-12-27; promotional VPS rates require upfront multi-month billing and renew at higher prices.

- A Hostinger KVM 2 VPS is listed at **$8.99/month promotional** when paid for 24 months (**$215.76 upfront**) and **$14.99/month renewal**, with 2 vCPU, 8 GB RAM, and 100 GB NVMe. This can host the single-instance web app and a low-volume CPU video-worker process, but sustained/concurrent FFmpeg work may require KVM 4 (listed at **$12.99 promotional / $28.99 renewal**). Validate workload, persistence, reverse-proxy limits, and disk growth against the exact plan before deployment.
- RunPod lists a 24 GB Serverless GPU tier at **$0.75 per GPU-hour**: roughly **$7.50 for 10 hours**, **$15 for 20 hours**, or **$37.50 for 50 hours** of billed GPU usage. This is a usage illustration only; cold starts, model fit, queue time/billing policy, storage, and actual inference duration affect costs. A compatible photo/video worker and model endpoint are not included or configured here.
- Therefore, a rough low-volume baseline on one KVM 2 plus 10 GPU-hours is **about $22.49/month at renewal** (or $16.49 promotional monthly equivalent), before tax, domain, extra storage/egress, backups beyond included plan features, and any API fees. This excludes separate worker hosting if the workload requires it.
- Text-generation/API costs are **not estimable until a provider and model are selected**; billing is provider/token-specific. Estimate from expected prompt/output token volume and the provider's live rate card. No AI/API credentials are configured by default.

Price sources: [Hostinger VPS pricing](https://www.hostinger.com/vps-hosting) and [RunPod GPU pricing](https://www.runpod.io/pricing). Rates change by region, term, and provider policy; confirm before purchase.

Outstanding before production: deploy to and verify the actual Hostinger plan, confirm persistent storage/reverse-proxy/body/streaming limits, configure HTTPS and trusted proxy hops, backups, and malware scanning. Authentication rate limits remain per-process, and a multi-instance deployment needs shared rate-limit storage and shared object storage. Phase 2 photo GPU inference, Wan image-to-video, and any external text provider still require compatible endpoint handlers, model/license review, credentials, billing controls, and real-device validation. Acceptance tests use synthetic images/clips and fake worker providers; real GPU processing, FFmpeg execution on production footage, external account publication, and live deployment have not been verified. No social content is automatically published.
