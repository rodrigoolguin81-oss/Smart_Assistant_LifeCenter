---
type: plan
spec_id: SPEC-012
title: patient contact at booking — Technical Plan
description: How to build SPEC-012 — preflight, the modules test-first (citas.js, consentimiento.js, recepcion.js), the new SQL 008_patient_contact.sql test-first on the Neon test branch, then main with confirmation, A's draft with pinned data and invented names, the exports and the docs. B, Gemini and the pseudonymizer do not change; C changes only in SQL.
tags: [plan, booking, consent, personal-data, SPEC-012]
status: implemented
sources: [./spec.md, ./clarifications.md]
generated: { by: claude-code, at: 2026-11-30T00:00:00Z }
verified: { by: human, at: 2026-11-30T00:00:00Z }
stale_after: null
---

# patient contact at booking — Plan

Every step waits for the human's confirmation before the next. Nothing touches Neon `main` or
publishes a workflow without it. Every step that re-applies the schema (`python -m
app.infra.schema`, the `tests/infra` pytest, the `kb` ingest tests) is announced first, even on the
test branch.

## Step 0 — Preflight (read-only)

- Check the host behind each credential A uses (AGENTS.md «Preflight»), with hosts abbreviated.
- Record A, B and C's published versions and settings; check A saves no executions.
- Check the `reminder_key` and the encryption helpers exist on both branches (read-only).

## Step 1 — Modules, test first (Node; PC4–PC10, PC12b, PC13, PC22)

- **`citas.js`** (and `citas.test.js` red first):
  - the fixed texts and `CONTACT_TEXT_VERSION = '1'`;
  - the new callbacks (`bk:` with type and slot, ≤ 64 bytes): offer, «Sí, darlos», «No, sin
    datos», «Confirmar» with contact;
  - `cleanPhone` / `validName` / `validPhone` (O3, D8);
  - the step decision: accept a field, retry, give up at the third failure, stale step;
  - `CONFIRM_TEXT` + `CONTACT_LINE_TEXT`; the group texts (`RECEPTION_CONTACT_TEXT`, `MOVED`,
    `CANCELLED`) with the `C-` code.
- **`consentimiento.js`** (and its test): the route `contact_text` when a valid contact step
  exists, read from the consent lookup like `handoff_awaiting`; urgency only for `severe` or
  `reported_state` in that step (O2); `classifyUpdate` keeps the raw text for that route only.
  `CONSENT_TEXT_VERSION` stays `'1'`.
- **`recepcion.js`** (and its test): `groupAction` ignores a reply to a contact message (PC12b),
  recognized by the replied message's text starting with `[C-`. `classifyUpdate` passes
  `replyToText` (only its first characters).
- **`urgencias.js`:** no change; the step uses its existing `level` and `matched`.

## Step 2 — SQL, test first on the Neon test branch (PC11, PC14–PC18, PC21, PC23)

- New `app/infra/sql/008_patient_contact.sql`, applied after `007`:
  - `agenda_contacts` (appointment id → `ON DELETE CASCADE`, `code` `C-XXXX` unique, `name_enc`,
    `phone_enc`, `consent_version`, `consented_at`, `delete_after`);
  - `agenda_contact_pending` (subject, type, start, step, attempts, `name_enc`, `expires_at`);
  - functions: `contact_start`, `contact_step` (store a field, count attempts), `contact_drop`,
    `contact_book` (book + move the data in one transaction, return the code and the decrypted
    data only for the group message), `contact_moved` / `contact_cancelled` (return the code),
    `contact_forget` (withdrawal), `contact_purge` (expired steps and `delete_after`);
  - the move, cancel and withdrawal functions of `005` and `006` call the new ones, without
    changing their signatures or tables;
  - `reminder_claim_due` calls `contact_purge` (as with `handoff_purge_at`, skipped if absent).
- `tests/infra/test_patient_contact.py`, red first: encryption at rest (no plain name or phone in
  any column), the 15-minute step, attempts, the transaction on a failed booking, cascade on cancel,
  move keeps the data and recomputes `delete_after`, withdrawal deletes all, purge after 7 days,
  unique `C-` codes, and that `agenda_appointments` keeps its shape.
- **Warn the human before running it** (it re-applies the schema on the test branch).

## Step 3 — Neon `main` (with confirmation)

- Show the host (abbreviated) and the exact command; apply `008` to `main` only after the human
  confirms. Read back the tables and functions; no data is written.

## Step 4 — A's draft, pinned data (PC24)

- Through the MCP, on A's draft only:
  - the module nodes carry the new modules (sync checks);
  - new Postgres nodes for the contact functions;
  - the route for the contact step, which goes around «Seudonimizar» for the raw text but still
    through «Detectar urgencia» (O2);
  - the group message nodes for PC12, PC14 and PC15.
- `saveManualExecutions` on only during the pinned runs, then off and read back (SPEC-005 A4).
- Pinned runs with **invented names and phones only**, one per acceptance scenario of the spec.
- Read each run read-only: the text the patient reads, what the group reads, and that no name or
  phone reaches B, the log or anything stored.

## Step 5 — Exports and docs (PC24)

- After the human publishes A: re-export A (and C if its notes are published), with no secret or
  personal data; the push scan (hosts, keys, chat ids, the group id with and without `-100`).
- README («Demo»: the contact step, its limits), `specs/index.md`, and the spec, plan and tasks
  marked implemented.

## Risks carried from the spec

- First identifying data stored; blocked for real patients until DEP-04.
- The copy in the reception group follows the group's 1-week timer, not the 7 days.
- The encryption key lives in the same database.
