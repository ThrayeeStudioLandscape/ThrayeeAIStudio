# Thrayee AI Studio

Thrayee Studio's private workspace for landscape project records and original media. The first development phase covers project management and media intake only; AI image enhancement, captions, video generation, approvals, and publishing are not implemented yet.

## Phase 1 — Project and media management

- Create, search, view, and edit landscape project records.
- Upload and preview JPEG, PNG, WebP, MP4, MOV, and WebM files (one file per upload, up to 50 MB by default).
- Store source files under server-generated names, verify file signatures, calculate SHA-256 checksums, and serve originals without a mutation endpoint.
- Persist project and media metadata in SQLite. The initial schema is in `migrations/001_initial.sql`.
- Use a responsive project library and project detail view, with explicit empty and error states.

## Local development

Requirements: Node.js 20.19+ or 22.12+ and npm.

1. Copy `.env.example` to `.env` if you need to change the defaults.
2. Install dependencies with `npm install`.
3. Run `npm run dev`. The Vite interface and API are available at `http://127.0.0.1:5173`.
4. Run checks with `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`.
5. For a production-style local run, build with `npm run build`, then start with `npm start` at `http://127.0.0.1:3001`.

The database and original files are created locally in `data/` and `storage/`. Both paths can be changed through `DATABASE_PATH` and `STORAGE_PATH`. Keep these directories on private, backed-up storage; neither is committed to source control.

## Operational and security notes

- The API binds to `127.0.0.1` by default. There is no sign-in or multi-user access control in Phase 1. Do not bind it to a public or shared network; add authentication and authorization before deployment beyond a trusted local machine.
- Uploads are constrained by size and detected content type, staged on disk, and renamed to generated identifiers. Original media is not transformed or overwritten. A future enhancement must write a separate derived asset.
- Only raster image and common video types are accepted; SVG and arbitrary documents are rejected. File signature checks are an intake safeguard, not a substitute for malware scanning in a public deployment.
- AI providers, GPU services, cloud storage, and external APIs are not configured or called.
- Configure regular backups for the SQLite database and `storage/` originals. Restore both together to preserve media references.

## Phase status

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Project and media management | Implemented and locally verified |
| 2 | AI landscape photo cleaning and enhancement | Not started |
| 3 | Marketing creative and caption generation | Not started |
| 4 | Video editing and image-to-video generation | Not started |
| 5 | Human review, approval, and export | Not started |

Phase 1 outstanding before production use: authentication/authorization, malware scanning, configurable retention/backup operations, and deployment-specific storage. These are intentionally not represented as working features.
