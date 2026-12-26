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
- Dashboard, Projects, Media Library, Settings, AI Photo Studio, Creative Studio, and the Phase 4 Video Studio are active sections. Approval Center remains a separate future workflow.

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

## Phase 3 Creative Studio

- Brand settings start with the supplied identity: exact name `Thrayee Studio`, `+91 96769 43498`, `shruthi@thrayeestudio.in`, `https://thrayeestudio.in`, and Hyderabad, India. The brand name is fixed. Users can update visual preferences, CTA, and contact values; the defaults remain the provided official information.
- Upload the official logo as PNG, JPEG, or WebP (5 MB maximum). The server checks its file signature and dimensions, stores the original immutable bytes in private storage, and only scales it proportionally when composing a new export.
- Campaign photographs default to completed, approved photo-processing results. Users can explicitly enable original, unapproved project photos; before-and-after creatives require an approved processed image and use its unchanged source as the before image.
- Built-in templates cover Instagram portrait 4:5, Story/Reels cover 9:16, square 1:1, YouTube thumbnail 16:9, YouTube community 1:1, multi-image carousel, and before-and-after. Users can save reusable layout templates.
- The canvas editor adds a headline, CTA, brand identity, and contact details, supports headline dragging/resizing and alignment, previews multiple selected images one slide at a time, and exports PNG locally. It never changes the selected source or logo, and never publishes to a social platform.
- Campaigns are stored with their linked project, platform/format, selected image references, copy fields, layout, template, and draft/ready/exported/archived status. Exporting is a user action; no scheduled publishing or external social account is connected.
- AI copy is generated through a replaceable server-side `TextGenerationProvider`. The included adapter uses an OpenAI-compatible chat-completions endpoint configured by `TEXT_GENERATION_URL`, `TEXT_GENERATION_API_KEY`, and `TEXT_GENERATION_MODEL`. Credentials stay on the server. Without all three values, the UI clearly reports that AI generation is unavailable while manual writing, campaign saving, and PNG export remain usable.
- The generator receives project description/location/category and configured brand details, with instructions not to invent missing facts or contact details. Review generated copy before use; model output is not independently verified.

## Phase 4 Video Studio

- Upload MP4, MOV, WebM, and 3GP clips (up to 10 files per request and 30 clips per project) and MP3, M4A, AAC, WAV, OGG, FLAC, or WebM background audio. The default per-file limit is 250 MiB (`MAX_VIDEO_UPLOAD_BYTES`). Signatures are checked, SHA-256 duplicates are rejected per project, and the source bytes are stored as immutable originals.
- Arrange and trim up to eight video/photo segments, add transitions, restrained exposure/contrast/saturation changes, optional stabilization, text and the already-uploaded official logo, and background audio. Photo slides use an approved processed image by default; selecting unapproved originals requires explicit opt-in. The FFmpeg output is a separate MP4 at Reels/Shorts 9:16, YouTube 16:9, or square 1:1.
- Web/API job records, worker queue, progress, retry attempts, logs, result storage keys, model information, and human review status are persisted. Only a user action submits a render/generation job. Generated videos and renders remain private; the application does not publish to social platforms.
- Rendering runs in the separate `video-service/` process/container, not in the Hostinger web process. The web and worker must see the **same durable local storage directory** at the same mounted path. The default `StorageAdapter` is local-filesystem-only; S3/object storage is not implemented. Deploy one web instance and one video-worker instance with private network access, persistent writable volumes, adequate CPU/RAM/disk, and a queue database volume. Do not expose port 8090 publicly.
- Build and start the worker with `npm ci && npm run build && npm run start:video`, or build the supplied `video-service/Dockerfile`. The image installs FFmpeg, ffprobe, and DejaVu fonts, and runs as the non-root `node` user. Configure its persistent `VIDEO_DATABASE_PATH`, `VIDEO_STORAGE_PATH`, and shared `VIDEO_SERVICE_TOKEN`; provide the shared media mount with permissions for the container's node user. The web service sets `VIDEO_SERVICE_URL` to the worker's private HTTPS URL and the same token. For local-only development HTTP is allowed for `localhost`.
- Rendering is disabled with an explicit worker status if the worker URL/token is absent or FFmpeg/ffprobe is unavailable. The worker limits each render to 8 segments, 180 seconds total, 1-hour/8K source videos, a 50-million-pixel image decoder limit, a 40-minute FFmpeg process timeout, and a 120 MiB output. Worker concurrency defaults to one. The worker must be isolated from unrelated workloads; FFmpeg parses untrusted media.
- AI image-to-video is optional and disabled until `VIDEO_RUNPOD_API_KEY` and `VIDEO_RUNPOD_ENDPOINT_ID` are configured **on the video worker**. The RunPod endpoint is expected to implement the typed base64 request/response contract in `video-service/runpod.ts`; this repository does not include that endpoint handler or download model weights. Generation is rate-limited to five submissions per account per hour in the web process. RunPod jobs are only started by explicit user submission, and provider retry policy/credits must be reviewed before enabling it.
- The default model identifier is `Wan2.2-TI2V-5B`. The official [Wan2.2 project](https://github.com/Wan-Video/Wan2.2) and [TI2V-5B model card](https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B-Diffusers) list Apache-2.0 licensing; their current documentation describes 720p inference and at least 24 GB VRAM (80 GB recommended for faster inference). Verify current model/weight terms, endpoint compatibility, privacy/data retention, hardware, and commercial use before deployment. Model licensing is not legal advice.
- Generative video can change building geometry, boundaries, paving, planting, or water features. Prompts request conservative motion but exact preservation is not guaranteed. Every result is labeled for human review; approve/reject decisions are recorded and do not publish anything.
- Clip audio is not currently mixed into the final render; when a background-music track is selected, it is the render's only audio track. Subtitle tracks, voiceover editing, pause detection, and automated publishing are not implemented.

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
9. To enable AI copy, set `TEXT_GENERATION_URL`, `TEXT_GENERATION_API_KEY`, and `TEXT_GENERATION_MODEL` in the server environment. The URL must be a complete OpenAI-compatible chat-completions endpoint; HTTPS is required except for localhost during development. Do not put these values in Vite/client variables.
10. To enable video rendering locally, run a separate video worker with FFmpeg/ffprobe available, a persistent `VIDEO_DATABASE_PATH`, and `VIDEO_STORAGE_PATH` pointing to the same directory used by the web app. Configure `VIDEO_SERVICE_URL`, `VIDEO_SERVICE_TOKEN` (at least 32 characters), and `MAX_VIDEO_UPLOAD_BYTES` on the web service. Run `npm run start:video` in the worker process. Set `VIDEO_RUNPOD_API_KEY` and `VIDEO_RUNPOD_ENDPOINT_ID` only after deploying and verifying a compatible endpoint. Otherwise Video Studio honestly reports that rendering/generation is unavailable.

SQLite migrations run automatically in version order at startup. Schema definitions are in `migrations/001_initial.sql`, `migrations/002_phase1_foundation.sql`, `migrations/003_phase2_photo_processing.sql`, and `migrations/004_phase3_creative.sql`; applied migration versions are recorded in the web database. The GPU service has its own persistent queue database and storage directory.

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
- Signature checks, dimension parsing, size limits, generated storage names, duplicate checks, and server-side authorization protect the upload path. These do not replace malware scanning; add scanning before accepting untrusted public uploads.
- The API is same-origin and does not emit cross-origin access headers. Mutating API requests reject cross-site fetches and mismatched origins; do not enable wildcard CORS for authenticated endpoints.
- A confirmed pre-processing deletion removes the original file and its metadata. Files tied to a processing job cannot be deleted through the API.
- Rate limiting uses an in-process store and resets on restart. A multi-instance deployment needs a shared rate-limit store and is outside this phase.
- Back up the SQLite database using a SQLite-aware online backup method and back up `STORAGE_PATH` together. Restore both consistently to preserve media references.
- The GPU queue database and `GPU_STORAGE_PATH` also require durable backups and private access. Avoid logging or exposing the submitted base64 photo payloads.
- The brand logo and exported campaign assets are private user content. Campaign text/images are not published by this application.
- No AI models, RunPod endpoint, GPU service, text-generation provider, external object storage, marketing API, or social publishing integration are configured by default. AI output quality, model licensing, residency, and commercial use are not certified.

## Phase status

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Authentication, projects, dashboard, settings, and photo library | Implemented and locally verified |
| 2 | AI landscape photo cleaning and enhancement | Integration scaffold implemented; real model processing blocked on a compatible worker, model/license review, and GPU-service deployment |
| 3 | Marketing creative and caption generation | Creative editor, campaigns, brand settings, exports, and provider adapter implemented; AI copy remains disabled until configured |
| 4 | Video editing and image-to-video generation | Editor, secure uploads, FFmpeg worker queue, and RunPod adapter implemented; rendering and generation require deploying/configuring the separate services |
| 5 | Human review, approval, and export | Not started |

Outstanding before production: confirm the selected Hostinger plan supports a persistent single-instance Node.js process and writable durable storage; configure HTTPS, trusted proxy hops, backups, and malware scanning. Authentication rate limits remain per-process, and a multi-instance deployment needs shared session-adjacent operational infrastructure. Phase 2+ integrations are intentionally not represented as working features.
