-- SPEC-012 (specs/013-patient-contact): the patient's name and phone at booking, opt-in. Idempotent.
-- Name and phone are stored only encrypted (pgcrypto with reminder_key, as the chat ids of SPEC-009) and
-- deleted 7 days after the appointment (D3), at once on cancel, and all on consent withdrawal (D9).
-- No existing table changes shape (PC21). Depends on 003, 004, 005 and 006.

-- --- Tables ----------------------------------------------------------------------------------------

-- The contact step of one patient (PC3, PC6–PC10): at most one per subject, valid 15 minutes (P2).
CREATE TABLE IF NOT EXISTS agenda_contact_pending (
    subject         text        PRIMARY KEY CHECK (subject ~ '^[0-9a-f]{64}$'),
    type_code       text        NOT NULL REFERENCES agenda_types (code),
    starts_at       timestamptz NOT NULL,
    step            text        NOT NULL CHECK (step IN ('name', 'phone', 'ready')),
    attempts        integer     NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 2),
    name_enc        bytea,
    phone_enc       bytea,
    consent_version text        NOT NULL CHECK (consent_version ~ '^[0-9]{1,8}$'),
    consented_at    timestamptz NOT NULL,
    expires_at      timestamptz NOT NULL,
    CHECK ((step = 'name') = (name_enc IS NULL)),
    CHECK ((step = 'ready') = (phone_enc IS NOT NULL))
);
REVOKE ALL ON agenda_contact_pending FROM PUBLIC;

-- The contact data of one booked appointment (PC11, PC14–PC18).
CREATE TABLE IF NOT EXISTS agenda_contacts (
    appointment_id  uuid        PRIMARY KEY REFERENCES agenda_appointments (id) ON DELETE CASCADE,
    code            text        NOT NULL UNIQUE CHECK (code ~ '^C-[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{4}$'),
    name_enc        bytea       NOT NULL,
    phone_enc       bytea       NOT NULL,
    consent_version text        NOT NULL CHECK (consent_version ~ '^[0-9]{1,8}$'),
    consented_at    timestamptz NOT NULL,
    delete_after    timestamptz NOT NULL
);
REVOKE ALL ON agenda_contacts FROM PUBLIC;

-- What A must tell the reception group after a move or a cancel (PC14, PC15): the code and, for a
-- move, the new start. No name, no phone. Taken (and deleted) by A right after; 1 hour at most.
CREATE TABLE IF NOT EXISTS agenda_contact_notices (
    id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    subject    text        NOT NULL CHECK (subject ~ '^[0-9a-f]{64}$'),
    code       text        NOT NULL CHECK (code ~ '^C-[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{4}$'),
    kind       text        NOT NULL CHECK (kind IN ('moved', 'cancelled')),
    starts_at  timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((kind = 'moved') = (starts_at IS NOT NULL))
);
REVOKE ALL ON agenda_contact_notices FROM PUBLIC;

-- --- Encryption (PC18): the reminder key; no format check, unlike agenda_chat_encrypt --------------

CREATE OR REPLACE FUNCTION contact_encrypt(p_value text) RETURNS bytea
LANGUAGE plpgsql VOLATILE SET search_path = public, pg_temp
AS $$
BEGIN
    IF p_value IS NULL THEN RAISE EXCEPTION 'contact_encrypt: no value'; END IF;
    RETURN pgp_sym_encrypt(p_value, (SELECT encode(k.key, 'hex') FROM reminder_key k));
END
$$;

CREATE OR REPLACE FUNCTION contact_decrypt(p_enc bytea) RETURNS text
LANGUAGE sql STABLE SET search_path = public, pg_temp
AS $$
    SELECT CASE WHEN p_enc IS NULL THEN NULL
                ELSE pgp_sym_decrypt(p_enc, (SELECT encode(k.key, 'hex') FROM reminder_key k)) END;
$$;

-- --- Purge (PC10, PC17): stale steps, contact data past delete_after, notices older than 1 hour -----
CREATE OR REPLACE FUNCTION contact_purge_at(p_now timestamptz) RETURNS integer
LANGUAGE plpgsql VOLATILE SET search_path = public, pg_temp
AS $$
DECLARE v_a integer; v_b integer; v_c integer;
BEGIN
    DELETE FROM agenda_contact_pending p WHERE p.expires_at <= p_now;
    GET DIAGNOSTICS v_a = ROW_COUNT;
    DELETE FROM agenda_contacts c WHERE c.delete_after <= p_now;
    GET DIAGNOSTICS v_b = ROW_COUNT;
    DELETE FROM agenda_contact_notices n WHERE n.created_at <= p_now - interval '1 hour';
    GET DIAGNOSTICS v_c = ROW_COUNT;
    RETURN v_a + v_b + v_c;
END
$$;

-- --- The contact step ------------------------------------------------------------------------------

-- PC3: «Sí, darlos» → a new step 'name' for this slot, valid 15 minutes; it replaces any older step.
CREATE OR REPLACE FUNCTION contact_start_at(p_from_id text, p_type text, p_start timestamptz, p_version text,
                                            p_now timestamptz) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = public, pg_temp
AS $$
DECLARE v_subject text;
BEGIN
    v_subject := agenda_subject(p_from_id);   -- rejects anything but a Telegram user id
    PERFORM contact_purge_at(p_now);
    DELETE FROM agenda_contact_pending p WHERE p.subject = v_subject;
    INSERT INTO agenda_contact_pending (subject, type_code, starts_at, step, attempts, consent_version,
                                        consented_at, expires_at)
    VALUES (v_subject, p_type, p_start, 'name', 0, p_version, p_now, p_now + interval '15 minutes');
    RETURN 'started';
END
$$;

-- For the consent lookup in A (PC6): the patient's valid step, or no row. No name or phone is returned.
CREATE OR REPLACE FUNCTION contact_pending_at(p_from_id text, p_now timestamptz)
RETURNS TABLE (step text, attempts integer, type_code text, starts_at timestamptz)
LANGUAGE plpgsql VOLATILE SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
    PERFORM contact_purge_at(p_now);
    RETURN QUERY SELECT p.step, p.attempts, p.type_code, p.starts_at FROM agenda_contact_pending p
                 WHERE p.subject = agenda_subject(p_from_id) AND p.step IN ('name', 'phone');
END
$$;

-- PC7–PC9: store a field (p_value) or count a rejection (p_value NULL, p_attempts = rejections so far).
-- Results: stored (name kept, ask the phone) | ready (+ name and phone, for the confirmation) | retry |
-- expired (no valid step for that field) | invalid (a value that breaks D8/O3: never stored).
CREATE OR REPLACE FUNCTION contact_step_at(p_from_id text, p_field text, p_value text, p_attempts integer,
                                           p_now timestamptz)
RETURNS TABLE (result text, name text, phone text)
LANGUAGE plpgsql VOLATILE SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
    v_subject text;
    p         agenda_contact_pending;
BEGIN
    v_subject := agenda_subject(p_from_id);
    PERFORM contact_purge_at(p_now);
    SELECT * INTO p FROM agenda_contact_pending x WHERE x.subject = v_subject AND x.step = p_field FOR UPDATE;
    IF NOT FOUND OR p_field NOT IN ('name', 'phone') THEN
        RETURN QUERY SELECT 'expired'::text, NULL::text, NULL::text;
        RETURN;
    END IF;
    IF p_value IS NULL THEN
        IF p_attempts IS NULL OR p_attempts NOT BETWEEN 1 AND 2 THEN
            RETURN QUERY SELECT 'invalid'::text, NULL::text, NULL::text;
            RETURN;
        END IF;
        UPDATE agenda_contact_pending x SET attempts = p_attempts WHERE x.subject = v_subject;
        RETURN QUERY SELECT 'retry'::text, NULL::text, NULL::text;
        RETURN;
    END IF;
    -- The same rules as citas.js (D8, O3), checked again here: nothing invalid is ever encrypted.
    IF (p_field = 'name' AND (btrim(p_value) = '' OR length(btrim(p_value)) > 60 OR p_value <> btrim(p_value)))
       OR (p_field = 'phone' AND (p_value !~ '^\+?[0-9]+$' OR length(p_value) NOT BETWEEN 9 AND 15)) THEN
        RETURN QUERY SELECT 'invalid'::text, NULL::text, NULL::text;
        RETURN;
    END IF;
    IF p_field = 'name' THEN
        UPDATE agenda_contact_pending x SET name_enc = contact_encrypt(p_value), step = 'phone', attempts = 0
        WHERE x.subject = v_subject;
        RETURN QUERY SELECT 'stored'::text, NULL::text, NULL::text;
        RETURN;
    END IF;
    UPDATE agenda_contact_pending x SET phone_enc = contact_encrypt(p_value), step = 'ready'
    WHERE x.subject = v_subject;
    RETURN QUERY SELECT 'ready'::text, contact_decrypt(p.name_enc), p_value;
END
$$;

-- PC2, PC9: «No, sin datos» or the third rejection → the step and its data go.
CREATE OR REPLACE FUNCTION contact_drop(p_from_id text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path = public, pg_temp
AS $$
BEGIN
    DELETE FROM agenda_contact_pending p WHERE p.subject = agenda_subject(p_from_id);
    RETURN FOUND;
END
$$;

-- PC11: «Confirmar» with the contact data → book (agenda_book_at, unchanged), and only if it was
-- booked, move the data to agenda_contacts with a new C- code. The step goes in every case. A step
-- that expired (or another slot) books anonymous: code, name and phone come back NULL.
CREATE OR REPLACE FUNCTION contact_book_at(p_type text, p_start timestamptz, p_from_id text, p_now timestamptz)
RETURNS TABLE (result text, reason text, appointment_id uuid, starts_at timestamptz, ends_at timestamptz,
               code text, name text, phone text)
LANGUAGE plpgsql VOLATILE SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
    v_alpha constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    v_subject text;
    p         agenda_contact_pending;
    b         record;
    v_code    text;
    v_bytes   bytea;
BEGIN
    v_subject := agenda_subject(p_from_id);
    PERFORM contact_purge_at(p_now);
    SELECT * INTO p FROM agenda_contact_pending x
    WHERE x.subject = v_subject AND x.step = 'ready' AND x.type_code = p_type AND x.starts_at = p_start;
    DELETE FROM agenda_contact_pending x WHERE x.subject = v_subject;

    SELECT * INTO b FROM agenda_book_at(p_type, p_start, p_from_id, p_now);
    IF b.result <> 'booked' OR p.subject IS NULL THEN
        RETURN QUERY SELECT b.result, b.reason, b.appointment_id, b.starts_at, b.ends_at,
                            NULL::text, NULL::text, NULL::text;
        RETURN;
    END IF;
    FOR i IN 1..20 LOOP
        v_bytes := gen_random_bytes(4);
        v_code := 'C-' || substr(v_alpha, get_byte(v_bytes, 0) % 31 + 1, 1) || substr(v_alpha, get_byte(v_bytes, 1) % 31 + 1, 1)
                       || substr(v_alpha, get_byte(v_bytes, 2) % 31 + 1, 1) || substr(v_alpha, get_byte(v_bytes, 3) % 31 + 1, 1);
        BEGIN
            INSERT INTO agenda_contacts (appointment_id, code, name_enc, phone_enc, consent_version, consented_at,
                                         delete_after)
            VALUES (b.appointment_id, v_code, p.name_enc, p.phone_enc, p.consent_version, p.consented_at,
                    b.ends_at + interval '7 days');
            RETURN QUERY SELECT b.result, b.reason, b.appointment_id, b.starts_at, b.ends_at, v_code,
                                contact_decrypt(p.name_enc), contact_decrypt(p.phone_enc);
            RETURN;
        EXCEPTION WHEN unique_violation THEN
            -- another appointment has this code: draw again
        END;
    END LOOP;
    RAISE EXCEPTION 'contact_book: no free code';
END
$$;

-- --- Lifecycle (PC14, PC15): a deferred trigger, like agenda_reminder_follow (SPEC-009) ------------
-- At commit: cancelled with replaced_by (a move) → the data follows the new appointment, delete_after
-- recomputed, and a 'moved' notice; cancelled without it → the data goes, and a 'cancelled' notice.
CREATE OR REPLACE FUNCTION agenda_contact_follow() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp
AS $$
DECLARE
    cur   agenda_appointments;
    newer agenda_appointments;
    c     agenda_contacts;
BEGIN
    SELECT * INTO cur FROM agenda_appointments x WHERE x.id = NEW.id;
    IF NOT FOUND OR cur.status <> 'cancelled' THEN RETURN NULL; END IF;
    SELECT * INTO c FROM agenda_contacts x WHERE x.appointment_id = cur.id;
    IF NOT FOUND THEN RETURN NULL; END IF;
    IF cur.replaced_by IS NULL THEN
        DELETE FROM agenda_contacts x WHERE x.appointment_id = cur.id;
        INSERT INTO agenda_contact_notices (subject, code, kind) VALUES (cur.subject, c.code, 'cancelled');
        RETURN NULL;
    END IF;
    SELECT * INTO newer FROM agenda_appointments x WHERE x.id = cur.replaced_by;
    UPDATE agenda_contacts x SET appointment_id = newer.id, delete_after = newer.ends_at + interval '7 days'
    WHERE x.appointment_id = cur.id;
    INSERT INTO agenda_contact_notices (subject, code, kind, starts_at)
    VALUES (cur.subject, c.code, 'moved', newer.starts_at);
    RETURN NULL;
END
$$;

DROP TRIGGER IF EXISTS agenda_contact_follow ON agenda_appointments;
CREATE CONSTRAINT TRIGGER agenda_contact_follow
    AFTER UPDATE OF status, replaced_by ON agenda_appointments
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION agenda_contact_follow();

-- PC14, PC15: what A posts to the group after a move or a cancel; taken once.
CREATE OR REPLACE FUNCTION contact_notices_take(p_from_id text)
RETURNS TABLE (code text, kind text, starts_at timestamptz)
LANGUAGE plpgsql VOLATILE SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
    RETURN QUERY DELETE FROM agenda_contact_notices n WHERE n.subject = agenda_subject(p_from_id)
                 RETURNING n.code, n.kind, n.starts_at;
END
$$;

-- PC16: consent withdrawn → every contact datum, step and notice of the patient goes; the appointments stay.
CREATE OR REPLACE FUNCTION contact_forget(p_from_id text) RETURNS integer
LANGUAGE plpgsql VOLATILE SET search_path = public, pg_temp
AS $$
DECLARE v_subject text; v_n integer;
BEGIN
    v_subject := agenda_subject(p_from_id);
    DELETE FROM agenda_contacts c USING agenda_appointments a
    WHERE a.id = c.appointment_id AND a.subject = v_subject;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    DELETE FROM agenda_contact_pending p WHERE p.subject = v_subject;
    DELETE FROM agenda_contact_notices n WHERE n.subject = v_subject;
    RETURN v_n;
END
$$;

-- --- Public functions (what n8n calls): no time parameter, always now() ----------------------------

CREATE OR REPLACE FUNCTION contact_start(p_from_id text, p_type text, p_start timestamptz, p_version text)
RETURNS text LANGUAGE sql VOLATILE SET search_path = public, pg_temp
AS $$ SELECT contact_start_at(p_from_id, p_type, p_start, p_version, now()); $$;

CREATE OR REPLACE FUNCTION contact_pending(p_from_id text)
RETURNS TABLE (step text, attempts integer, type_code text, starts_at timestamptz)
LANGUAGE sql VOLATILE SET search_path = public, pg_temp
AS $$ SELECT * FROM contact_pending_at(p_from_id, now()); $$;

CREATE OR REPLACE FUNCTION contact_step(p_from_id text, p_field text, p_value text, p_attempts integer)
RETURNS TABLE (result text, name text, phone text)
LANGUAGE sql VOLATILE SET search_path = public, pg_temp
AS $$ SELECT * FROM contact_step_at(p_from_id, p_field, p_value, p_attempts, now()); $$;

CREATE OR REPLACE FUNCTION contact_book(p_type text, p_start timestamptz, p_from_id text)
RETURNS TABLE (result text, reason text, appointment_id uuid, starts_at timestamptz, ends_at timestamptz,
               code text, name text, phone text)
LANGUAGE sql VOLATILE SET search_path = public, pg_temp
AS $$ SELECT * FROM contact_book_at(p_type, p_start, p_from_id, now()); $$;

CREATE OR REPLACE FUNCTION contact_purge() RETURNS integer
LANGUAGE sql VOLATILE SET search_path = public, pg_temp
AS $$ SELECT contact_purge_at(now()); $$;
