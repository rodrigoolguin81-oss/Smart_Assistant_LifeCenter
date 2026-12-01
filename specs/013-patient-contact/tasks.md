---
type: tasks
spec_id: SPEC-012
title: patient contact at booking — Task Breakdown
description: Ordered tasks for SPEC-012 — preflight, modules test-first, SQL test-first on the test branch, Neon main with confirmation, A's draft with pinned data, exports and docs.
tags: [tasks, booking, consent, personal-data, SPEC-012]
status: implemented
sources: [./plan.md]
generated: { by: claude-code, at: 2026-11-30T00:00:00Z }
verified: { by: human, at: 2026-11-30T00:00:00Z }
stale_after: null
---

# patient contact at booking — Tasks

One task at a time, with the human's confirmation in between. Nothing is committed or pushed
unless the human asks. Names and phones in tests and pinned runs are invented.

- [x] W0: preflight, read-only (plan Step 0). 2026-11-30: A `fca67235`, B `e29344ad` (no draft left), C `9b8ccecd` (notes in draft); A and C save no executions; «Neon main» reaches `main` (only `main` has the `reception_settings` row); `reminder_key`, `pgcrypto` and the SPEC-009 helpers on both branches; no `agenda_contacts` yet.
- [x] W1: `citas.js` test-first — texts, version, callbacks, validation, step decision (Step 1). 2026-11-30: red (13 checks), then green; only the sync check with A waits for W5.
- [x] W2: `consentimiento.js` and `recepcion.js` test-first — contact route, O2 urgency rule,
  ignored replies to `[C-` messages (Step 1). 2026-12-01: O2 refined (urgent AND (reported_state OR a first-person mark); severe always); red, then green; only the sync checks with A wait for W5.
- [x] W3: `008_patient_contact.sql` and `tests/infra/test_patient_contact_sql.py`, red then green on
  the Neon **test branch** — warn before running (Step 2). 2026-12-01: red (19 failed), schema applied to the test branch, 22/22 green; the reminder SQL tests still 41/41 after the `006` change.
- [x] W4: apply `008` to Neon `main`, after showing the host and the command and the human's
  confirmation (Step 3). 2026-12-01: applied to `main`; all counts unchanged, the three new tables empty, 9 functions, the trigger, and C's purge call.
- [x] W5: A's draft through the MCP, and pinned runs with invented data (Step 4). 2026-12-01: 9 new
  nodes and 20 connections, the 13 module nodes checked byte by byte; 12 pinned runs (563–574), all
  as the spec; W5 fixes: «No, sin datos» → `contact_drop`, «Consultar agenda» calls `contact_drop`.
  2026-12-02: `CONTACT_OFFER` shortened by the human (no second question); A published `1fcf027a`
  and tested by the human in Telegram (with and without data, the `[C-…]` message in the group).
- [x] W6: after the human publishes, exports, push scan, README and `specs/index.md` (Step 5).
  2026-12-02: A exported (`1fcf027a`, 78 nodes); «Mensaje para el grupo» in the sync check; C not
  exported (its notes are not published).
