---
type: clarifications
spec_id: SPEC-012
title: patient contact at booking — Clarifications
description: Ask the patient for name and phone when booking, just before confirming, with a separate opt-in consent, so the clinic knows who comes. Stored encrypted in Neon and deleted 7 days after the appointment; never sent to Gemini; the pseudonymizer does not change. The human's decisions of 2026-11-30 are written in, including the four open points O1–O4, decided as recommended.
tags: [clarifications, booking, consent, personal-data, SPEC-012, SPEC-006, SPEC-007, SPEC-008, SPEC-010, DEP-04]
status: verified
sources: [../../docs/03-prd.md, ../006-consent/spec.md, ../008-booking/spec.md, ../009-move-cancel/spec.md, ../010-reminders/spec.md, ../011-reception-handoff/spec.md, ../004-urgencies/spec.md, ../005-pseudonymized-log/spec.md]
generated: { by: claude-code, at: 2026-11-30T00:00:00Z }
verified: { by: human, at: 2026-11-30T00:00:00Z }
stale_after: null
---

# patient contact at booking — Clarifications

## Number and folder

**SPEC-012**, folder `specs/013-patient-contact/` (the next free number).

## Goal

Today appointments are anonymous: `agenda_appointments` holds only an HMAC subject. The clinic
wants to know who comes. When booking, just before confirming, the bot offers to take the
patient's **name and phone**, under a **separate consent**. Without it, the appointment is booked
anonymous, as today.

## What exists today

- **Booking (SPEC-007, SPEC-008):** all buttons, no free text. A slot is tapped → `CONFIRM_TEXT`
  with «Confirmar» → `agenda_book`. A keeps no state between messages; every callback carries its
  own (BK13). A saves no executions (BK22, SPEC-005).
- **Text path in A:** every text goes «Seudonimizar» → «Detectar urgencia» → «Consultar
  consentimiento» → «Decidir». So the pseudonymizer and the urgency detector run **before** A
  knows the patient's step. «Seudonimizar» may replace a phone with `[TELEFONO]` and a name
  introduced as «me llamo …»; the urgency detector reads a bare «Dolores García» as a symptom
  (`dolor\w*`).
- **Encryption:** `agenda_chat_encrypt` / `agenda_chat_decrypt` (`006_reminders.sql`), pgcrypto
  with `reminder_key`, which lives in the same database (accepted for the demo, SPEC-006 and
  SPEC-009 limitations).
- **Purge:** `agenda_purge` deletes appointments 30 days after they end; C calls the purges every
  15 minutes (RH20).
- **Consent (SPEC-006):** `/privacidad` shows `CONSENT_NOTICE` («quito tu nombre, teléfono, DNI y
  email de los mensajes antes de procesarlos…»), version `'1'` (C22, C28).
- **Reception (SPEC-010):** a Telegram group with a 1-week auto-delete timer (RH24); handoff codes
  `R-`/`Q-`; the patient never sees a code (RH26).

## Decisions (human, 2026-11-30)

- **D1. Fields:** name and phone only, no email.
- **D2. When:** at booking, just before confirming, after a separate consent that explains the
  clinic will keep them.
- **D3. Retention:** encrypted in Neon; deleted **7 days after the appointment**.
- **D4. Optional:** if the patient does not accept, the appointment is booked anonymous, as today.
- **D5. How the clinic sees them:** a private message from the bot when the booking is confirmed,
  e.g. «[R-XXXX] Cita 03/12 10:00 · Juan García · 612345678». No new panel. *(see O1)*
- **D6. Urgency detector:** skipped while A waits for the name or the phone. *(replaced by O2)*
- **D7. Consent:** separate, with its own version. `/privacidad` keeps its version.
- **D8. Validation:** name not empty, at most 60 characters. Phone: only digits and `+`, 9 to 15
  characters. At most 2 attempts per field; at the third, the appointment goes on anonymous.
  *(see O3)*
- **D9. Lifecycle:** on a move the data stays; on a cancel it is deleted at once; on consent
  withdrawal all of it is deleted and the appointment stays, anonymous.
- **D10. Pseudonymizer:** unchanged. The new path is booking only and never reaches Gemini or B.

## Proposals (agent), to be verified

- **P1. Flow:** slot tapped → `CONTACT_OFFER` («Sí, darlos» / «No, sin datos») → `ASK_NAME` →
  `ASK_PHONE` → `CONFIRM_TEXT` plus a line with the name and phone → «Confirmar» → book, store
  the contact, notify the clinic. «No, sin datos», or the third failed attempt, goes to the
  current `CONFIRM_TEXT` (anonymous). Nothing is booked before «Confirmar» (BK15, BK16).
- **P2. State between messages:** A is stateless, but here it must remember the slot and the step
  across two text messages. A pending row in Neon (subject, type, start, step, attempts, the
  encrypted name once given), **valid 15 minutes**; after that the step is dropped and texts go
  the usual way. The callbacks keep carrying their own state as today.
- **P3. Raw text:** in a contact step A reads the name and phone from the original message (from
  «Clasificar»), not from «Seudonimizar»'s output, and passes them only to Neon (as `$1`/`$2`
  parameters, encrypted there). They never reach B, the log, the reception group or a stored
  execution.
- **P4. Consent per booking:** the contact row stores its own consent version and time; there is
  no separate per-patient consent row. Each booking asks again.
- **P5. Tables:** `agenda_contacts` (appointment id → cascade, encrypted name and phone,
  `consent_version`, `consented_at`, `delete_after = ends_at + 7 days`) and
  `agenda_contact_pending` (P2). Their own purge, called by the agenda functions and by C's
  `reminder_claim_due` (SQL only, C's nodes do not change).
- **P6. Tests first:** the new texts, the validation and the decision table in `citas.js` and
  `consentimiento.js` tests; the SQL functions with pytest on the Neon **test branch only**, warned
  before (it re-applies the schema); A with pinned data and invented names and phones only.

## Open points (conflicts with the decisions) — decided by the human on 2026-11-30, as recommended

- **O1. «Private message to reception» (D5).**
  - There is no reception bot or reception person in the system: reception is a group. A private
    message needs a staff member who has opened a chat with the bot, and their chat id stored
    (encrypted, like the group id, RH22).
  - A Telegram message keeps the name and phone **outside Neon and beyond the 7 days**. A bot
    cannot reliably delete old messages, and a private chat has no auto-delete unless the person
    sets one. The same holds for the group (its timer deletes after 1 week from posting, which
    may be **before** the appointment).
  - `R-` is the handoff code prefix; reusing it for appointments mixes the two.
  - **Recommendation:** (a) post it to the existing reception group, with a code of its own
    (`C-XXXX`), accepting and recording that the copy in Telegram follows the group's 1-week
    timer, not the 7 days; or (b) a private chat with one registered staff member, who sets a
    1-week auto-delete in that chat, also recorded as a limitation. Either way the data in Neon
    follows D3.
- **O2. Skipping the urgency detector (D6).** In the name step, a patient who writes «me duele
  mucho la muela» would have it stored as a name and sent to the clinic, and would get no urgency
  reply. That breaks SPEC-003 and SPEC-006 C2 (an urgency is always answered).
  - **Recommendation:** in a contact step, still run the detector, but answer as an urgency (and
    drop the step) only for a **severe** sign or a **reported state** («me duele», «me sangra»,
    `reported_state` in `urgencias.js`); a bare word such as «Dolores» (`doubt`) is taken as a
    name. This keeps names like Dolores working and keeps the safety rule.
- **O3. Phone format (D8).** People type «612 345 678» or «612-345-678». With «only digits and
  +», that fails twice and the appointment goes anonymous.
  - **Recommendation:** remove spaces, dashes, dots and brackets before checking; `+` only at the
    start; then 9–15 characters.
- **O4. Telling the clinic about changes (D9).** When an appointment with contact data is moved,
  cancelled, or the consent is withdrawn, does the clinic get a message too? Without one, its
  copy (O1) is out of date.
  - **Recommendation:** a short message for move and cancel («[C-XXXX] Cita movida a …» /
    «anulada»), with no name or phone.

## Decisions on the open points (human, 2026-11-30)

- **O1 → the reception group, with a code `C-XXXX`.** The contact message goes to the existing
  reception group, with a code of its own. Recorded as a limitation: that copy in Telegram follows
  the group's 1-week auto-delete timer (RH24), not D3's 7 days, and may be gone before an
  appointment more than a week away. In Neon the data follows D3.
- **O2 → the detector runs.** In a contact step, only a severe sign or a first-person reported
  state («me duele», «me sangra»: `severe` level, or `reported_state` in `urgencias.js`) is
  answered as an urgency, and the step is dropped; anything else (e.g. «Dolores», `doubt`) is
  taken as the field. This replaces D6.
  - **Refined by the human on 2026-12-01 (W2).** The detector of SPEC-003 reads «duele mucho la/el»
    as a hypothetical question and removes it before looking for first-person marks, so «me duele
    mucho la muela» comes out as `doubt`, like «Dolores García». The rule is therefore: an urgency
    when the level is `urgent` AND (`reported_state` OR a first-person mark in the text: «me», «mi»,
    «mis», «tengo», «estoy», «llevo», «noto»). A `severe` sign is always an urgency, as O2 said.
    «me duele mucho la muela» → urgency; «Dolores García» → name. `urgencias.js` does not change.
- **O3 → clean first.** Spaces, dashes, dots and brackets are removed from the phone before
  checking; `+` only at the start; then 9 to 15 characters.
- **O4 → a short notice to the group** when an appointment with contact data is moved or
  cancelled, with its `C-` code and no name or phone.

## Assumptions

- A1. The general consent (SPEC-006) must be in force for every booking step, as today (BK8).
- A2. One appointment per patient through the bot (SPEC-007 LIMIT) still holds.
- A3. The pending step lasts 15 minutes (P2).
- A4. Synthetic names and phones only in tests and pinned runs.

## Known limitations (to carry into the spec)

- This is the first identifying data the system stores. Name and phone tied to a dental
  appointment are personal data, probably health-related. **Still blocked for real patients
  until DEP-04**, like the rest of the bot.
- The encryption key lives in the same database (as for chat ids).
- Whatever copy goes to Telegram (O1) does not follow the 7-day deletion.

## Dependencies

SPEC-006 (consent, `/privacidad`, withdrawal), SPEC-007 and SPEC-008 (booking, move, cancel),
SPEC-009 (encryption helpers, C's purge), SPEC-010 (reception group, codes), SPEC-003 (urgencies),
SPEC-005 (no stored executions), DEP-04.
