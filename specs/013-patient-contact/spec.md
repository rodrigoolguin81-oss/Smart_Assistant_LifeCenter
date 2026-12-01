---
type: spec
spec_id: SPEC-012
title: patient contact at booking — Functional Spec
description: Requirements for taking the patient's name and phone at booking, just before confirming, under a separate opt-in consent with its own version — fixed texts, validation and attempts, a 15-minute pending step in Neon, encrypted storage deleted 7 days after the appointment (at once on cancel, all on withdrawal), the notice to the clinic, and the urgency rule in the contact step. B, Gemini and the pseudonymizer do not change. The open points O1–O4 were decided by the human on 2026-11-30 as recommended. EARS notation.
tags: [spec, booking, consent, personal-data, SPEC-012, SPEC-006, SPEC-007, SPEC-008, SPEC-010, DEP-04]
status: implemented
sources: [./clarifications.md, ../006-consent/spec.md, ../008-booking/spec.md, ../009-move-cancel/spec.md, ../010-reminders/spec.md, ../011-reception-handoff/spec.md]
generated: { by: claude-code, at: 2026-11-30T00:00:00Z }
verified: { by: human, at: 2026-11-30T00:00:00Z }
stale_after: null
---

# patient contact at booking — Specification

Written with the human's decisions D1–D10 of 2026-11-30 and the agent's proposals P1–P6
(clarifications), and the decisions on the open points O1–O4 (human, 2026-11-30).

## Glossary

- *Contact data*: the patient's name and phone for one appointment.
- *Contact step*: A is waiting for the name (`name`) or the phone (`phone`) of one patient.
- *Contact consent*: the separate opt-in of this spec, with `CONTACT_TEXT_VERSION`; it is not
  SPEC-006's consent and does not change its version.

## Requirements (EARS)

### The offer and the consent (D2, D4, D7)

- PC1. WHEN a slot is tapped (SPEC-007 BK15), A SHALL reply with `CONTACT_OFFER_TEXT` and the
  buttons «Sí, darlos» and «No, sin datos», and SHALL write nothing yet. Every callback SHALL carry
  the type and slot and fit in 64 bytes (BK13).
- PC2. WHEN «No, sin datos» is tapped, A SHALL reply with the current `CONFIRM_TEXT` and the
  booking SHALL go on as today, anonymous.
- PC3. WHEN «Sí, darlos» is tapped, A SHALL create a contact step `name` for that patient, type
  and slot, valid 15 minutes, and reply with `ASK_NAME_TEXT`.
- PC4. `CONTACT_TEXT_VERSION` SHALL be defined once, in the booking module. It SHALL be stored with
  each contact row. `CONSENT_TEXT_VERSION` (SPEC-006) and `/privacidad` SHALL NOT change.
- PC5. Every step of this spec SHALL require SPEC-006 consent in force, as BK8.

### The contact step (D6, D8, P2, P3)

- PC6. WHEN a text arrives from a patient with a valid contact step, A SHALL take the text from
  the original message (not from «Seudonimizar»), SHALL NOT call B, and SHALL NOT run the complaint
  phrases. The urgency detector SHALL run on the text (O2, refined by the human on 2026-12-01):
  IF the level is `severe`, OR the level is `urgent` AND (`reported_state` OR the text has a
  first-person mark: «me», «mi», «mis», «tengo», «estoy», «llevo», «noto»), THEN A SHALL drop the
  step and its data and answer as an urgency (SPEC-003); otherwise the text SHALL be taken as the
  field. «me duele mucho la muela» is an urgency; «Dolores García» is a name.
- PC7. The name SHALL be accepted when, after trimming, it is not empty and has at most 60
  characters. The phone SHALL be accepted when it has only digits and an optional leading `+`, 9
  to 15 characters, after removing spaces, dashes, dots and brackets (O3).
- PC8. WHEN a field is accepted, A SHALL store it encrypted in the pending row and ask for the next
  one (`ASK_PHONE_TEXT`), or, after the phone, reply with `CONFIRM_TEXT` followed by
  `CONTACT_LINE_TEXT` and «Confirmar» / «Elegir otro hueco».
- PC9. WHEN a field is rejected, A SHALL reply with `RETRY_NAME_TEXT` or `RETRY_PHONE_TEXT`. AT the
  third rejection of the same field, A SHALL drop the step and its data, and reply with
  `CONTACT_GAVE_UP_TEXT` followed by the anonymous `CONFIRM_TEXT`.
- PC10. A contact step older than 15 minutes SHALL be ignored and deleted; the next text SHALL go
  the usual way.

### Booking with contact data (D3, D5)

- PC11. WHEN «Confirmar» is tapped after PC8, A SHALL book as BK16 and, only if the booking
  succeeds, move the contact data to `agenda_contacts` for that appointment, with
  `consent_version`, `consented_at` and `delete_after = ends_at + 7 days`, and delete the pending
  row. IF the booking fails (taken, unavailable, limit), THEN no contact data SHALL be kept.
- PC12. WHEN a booking with contact data succeeds, A SHALL send the clinic
  `RECEPTION_CONTACT_TEXT` in the reception group (O1), with a new code `C-` + 4 characters from
  the handoff alphabet (no look-alikes), unique among the appointments with contact data and stored
  with them. The message SHALL carry no buttons.
- PC12b. A reply in the group to a contact message SHALL be ignored with no answer (it is not a
  handoff, so RH11's «ya está cerrada» does not apply).
- PC13. The patient SHALL never see a code (RH26). The name and phone SHALL appear only in the
  patient's own chat (`CONTACT_LINE_TEXT`) and in the message of PC12.

### Lifecycle (D9)

- PC14. WHEN an appointment with contact data is moved (SPEC-008), the contact data SHALL follow
  it, with `delete_after` recomputed from the new end, and A SHALL post `RECEPTION_MOVED_TEXT` in
  the reception group, with no name or phone (O4).
- PC15. WHEN an appointment with contact data is cancelled, its contact data SHALL be deleted in
  the same transaction, and A SHALL post `RECEPTION_CANCELLED_TEXT` in the reception group, with
  no name or phone (O4).
- PC16. WHEN the patient withdraws SPEC-006 consent, all their contact data and contact steps SHALL
  be deleted; their appointments SHALL stay, anonymous.
- PC17. Contact data SHALL be deleted when `delete_after` passes. The purge SHALL run in every
  contact function and in C's `reminder_claim_due` (SQL only; C's nodes do not change).

### Storage and privacy (D10, P3, P5)

- PC18. Name and phone SHALL be stored only encrypted (pgcrypto with `reminder_key`, as chat
  ids), in `agenda_contacts` and the pending table, and SHALL be decrypted only to build the
  message of PC12.
- PC19. The contact data SHALL never reach B, Gemini, the SPEC-005 log, a stored execution or the
  repository. A SHALL keep saving no executions; tests and pinned runs SHALL use invented names
  and phones only.
- PC20. `Seudonimizar`, B and the SPEC-006 notice texts SHALL NOT change.
- PC21. The new SQL SHALL live in a new `app/infra/sql/008_patient_contact.sql`; existing tables
  SHALL NOT change shape.

### Code and tests (P6)

- PC22. The texts, the validation, the callbacks and the decision of each step SHALL live in
  `n8n/code/citas.js` (and the route in `consentimiento.js`), tested first with Node; A's nodes
  SHALL carry the exact modules (sync checks).
- PC23. The SQL functions SHALL be tested first with pytest on the Neon **test branch only**,
  with the human warned before (it re-applies the schema); then applied to `main` with the
  human's confirmation.
- PC24. A SHALL be tested with pinned data (SPEC-005 A4 extension) and re-exported with no secret
  or personal data.

## Fixed texts (proposed)

- `CONTACT_OFFER_TEXT`: «¿Quieres dar tu nombre y teléfono a la clínica para esta cita? Los
  guardarán cifrados 7 días, o antes si la anulas o escribes /privacidad.» (changed by the human
  at W5, 2026-12-01/02.) Buttons: «Sí, darlos» / «No, sin datos».
- `ASK_NAME_TEXT`: «Escribe tu nombre y apellidos.»
- `ASK_PHONE_TEXT`: «Escribe tu teléfono, solo con números (y + delante si es de otro país).»
- `RETRY_NAME_TEXT`: «No he podido leer el nombre. Escríbelo otra vez (hasta 60 caracteres).»
- `RETRY_PHONE_TEXT`: «No he podido leer el teléfono. Escríbelo otra vez, solo con números.»
- `CONTACT_GAVE_UP_TEXT`: «No pasa nada: si quieres, reservo la cita sin tus datos.»
- `CONTACT_LINE_TEXT`: «A nombre de {nombre} · {telefono}.»
- `RECEPTION_CONTACT_TEXT` (O1): «[{codigo}] Cita {dd/mm} {hh:mm} · {nombre} · {telefono}»
- `RECEPTION_MOVED_TEXT` (O4): «[{codigo}] Cita movida al {dd/mm} a las {hh:mm}.»
- `RECEPTION_CANCELLED_TEXT` (O4): «[{codigo}] Cita anulada.»

## Acceptance criteria

- [ ] Module tests and SQL tests green (test branch only).
- [ ] Pinned runs: accept → name → phone → confirm (contact stored, clinic notified); «No, sin
  datos» (anonymous); three bad phones (anonymous); a phone with spaces (accepted); «Dolores» as a
  name (accepted); «me duele mucho» in the name step (urgency, step dropped); a stale step
  (ignored); cancel (contact deleted, group notice); move (contact kept, group notice); withdrawal
  (all contact deleted, appointment kept); a reply to a contact message in the group (ignored).
- [ ] No name or phone in B's executions, the log, the repo or the exports.
- [x] O1–O4 decided and the spec verified by the human before any code (2026-11-30).

## Known limitations

- First identifying data stored; still blocked for real patients until DEP-04.
- The encryption key lives in the same database.
- The copy sent to the reception group (PC12) follows the group's 1-week timer (RH24), not the
  7 days, and may disappear before an appointment more than a week away (O1).
- On consent withdrawal (PC16) the copy already posted in the group is not deleted.

## Out of scope

Email; a clinic panel; editing the data after booking; real patient data; changes to B, Gemini or
the pseudonymizer.
