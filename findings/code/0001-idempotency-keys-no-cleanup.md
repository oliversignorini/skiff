---
type: code
severity: minor
status: open
slice: baseline
source: reviewer
evidence: [lib/notes/service.ts, lib/db/schema.ts]
---

# `idempotency_keys` rows are never deleted

Every `POST /api/v1/notes` with an `Idempotency-Key` stores the key, the
request hash and the serialized response forever. It is correct (a replay of
an old key still returns the original note) but the table grows without bound.

Follow-up: a periodic delete of rows older than the replay window (24h is a
common contract), from a Vercel Cron route or a Neon scheduled job. It needs no
service-layer change: the key is only meaningful inside the window.
