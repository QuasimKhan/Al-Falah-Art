## Context
Vercel serves the frontend and Render hosts the API. The audited build can serve static HTML ahead of SSR and depends on runtime tracing.
## Goals / Non-Goals
Package and verify the exact serving artifact. Preserve transaction and authentication boundaries.
## Decisions
Use a self-contained renderer and test from isolation. Bound reads separately from uploads, decline disconnected writes immediately and recheck the authoritative state after interruptions. Key local drafts by record. Keep recovery operations versioned or guarded by current state.
## Risks / Trade-offs
An expired checkout might still settle. Never infer failure or start a replacement automatically. Keep stale holds for human review. Roll back the web and API revisions independently. Validate on a preview before promotion.
