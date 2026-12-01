"""SPEC-012 W3 — patient contact at booking in Neon (specs/013-patient-contact; PC3, PC6–PC18, PC21).

Runs against the Neon test branch (TEST_DATABASE_URL), never `main` (conftest refuses it).
Fake Telegram ids 902001… and invented names and phones only. Every appointment, contact datum, step
and notice of those ids is removed before and after each test. The keys are never selected.

Interface under test (plan Step 2):
  contact_start_at(from_id, type, start, version, now)       / contact_start(...)    -> 'started'
  contact_pending_at(from_id, now)                            / contact_pending(...)  -> (step, attempts, type_code, starts_at)
  contact_step_at(from_id, field, value, attempts, now)       / contact_step(...)     -> (result, name, phone)
  contact_drop(from_id)                                                               -> boolean
  contact_book_at(type, start, from_id, now)                  / contact_book(...)     -> (result, reason, appointment_id,
                                                                                         starts_at, ends_at, code, name, phone)
  contact_notices_take(from_id)                                                       -> (code, kind, starts_at)
  contact_forget(from_id)                                                             -> deleted contacts
  contact_purge_at(now)                                       / contact_purge()       -> deleted rows
  the deferred trigger agenda_contact_follow (cancel → delete + notice; move → follow + notice)
  reminder_claim_due_at (SPEC-009) also purges the contact data (PC17)
"""

import re
from datetime import date, datetime, time, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest

from app.infra.schema import apply_schema

MADRID = ZoneInfo("Europe/Madrid")
ROOT = Path(__file__).resolve().parents[2]
FAKE_IDS = [str(902001 + i) for i in range(10)]
A, B = FAKE_IDS[0], FAKE_IDS[1]
NAME, PHONE = "Juan García Prueba", "600000001"  # invented
VERSION = "1"
CODE = re.compile(r"^C-[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{4}$")


def _next_monday(d: date) -> date:
    return d + timedelta(days=(7 - d.weekday()) % 7 or 7)


def at(day: date, hhmm: str) -> datetime:
    h, m = map(int, hhmm.split(":"))
    return datetime.combine(day, time(h, m), MADRID)


MON = _next_monday(date.today() + timedelta(days=14))
if MON.month == 8:
    MON = _next_monday(date(MON.year, 9, 1))
TUE = MON + timedelta(days=1)
NOW = at(MON - timedelta(days=3), "07:00")  # the Friday before, 7:00 Madrid
SLOT = at(MON, "09:00")
SLOT_END = at(MON, "09:45")  # a «limpieza» lasts 45 minutes


def one(conn, sql, *args):
    return conn.execute(sql, args or None).fetchone()[0]


def _has(conn, fn):
    return conn.execute("SELECT to_regproc(%s) IS NOT NULL", (f"public.{fn}",)).fetchone()[0]


def _cleanup(conn):
    if _has(conn, "contact_forget"):
        for x in FAKE_IDS:
            conn.execute("SELECT contact_forget(%s)", (x,))
    if _has(conn, "agenda_subject"):
        conn.execute(
            "DELETE FROM agenda_appointments WHERE subject IN (SELECT agenda_subject(x) FROM unnest(%s::text[]) x)",
            (FAKE_IDS,),
        )


@pytest.fixture
def db(test_db):
    _cleanup(test_db)
    yield test_db
    _cleanup(test_db)


def start(conn, who=A, start_at=SLOT, now=NOW, type_code="limpieza"):
    return one(conn, "SELECT contact_start_at(%s, %s, %s, %s, %s)", who, type_code, start_at, VERSION, now)


def pending(conn, who=A, now=NOW):
    return conn.execute("SELECT step, attempts, type_code, starts_at FROM contact_pending_at(%s, %s)", (who, now)).fetchall()


def step(conn, field, value, attempts=0, who=A, now=NOW):
    return conn.execute("SELECT result, name, phone FROM contact_step_at(%s, %s, %s, %s, %s)",
                        (who, field, value, attempts, now)).fetchone()


def book(conn, who=A, start_at=SLOT, now=NOW, type_code="limpieza"):
    return conn.execute(
        "SELECT result, reason, appointment_id, starts_at, ends_at, code, name, phone FROM contact_book_at(%s, %s, %s, %s)",
        (type_code, start_at, who, now),
    ).fetchone()


def ready(conn, who=A, start_at=SLOT, now=NOW):
    """A whole contact step: start, name, phone."""
    start(conn, who, start_at, now)
    assert step(conn, "name", NAME, who=who, now=now)[0] == "stored"
    assert step(conn, "phone", PHONE, who=who, now=now) == ("ready", NAME, PHONE)


def contacts_of(conn, who=A):
    return conn.execute(
        "SELECT c.appointment_id, c.code, c.delete_after FROM agenda_contacts c JOIN agenda_appointments a ON a.id = c.appointment_id "
        "WHERE a.subject = agenda_subject(%s)", (who,)).fetchall()


def notices(conn, who=A):
    return conn.execute("SELECT code, kind, starts_at FROM contact_notices_take(%s)", (who,)).fetchall()


# --- The schema (PC18, PC21) -------------------------------------------------------------------------

def test_schema_file_is_008_patient_contact():
    assert (ROOT / "app" / "infra" / "sql" / "008_patient_contact.sql").exists()


def test_name_and_phone_have_only_encrypted_columns(db):
    for table in ("agenda_contacts", "agenda_contact_pending", "agenda_contact_notices"):
        cols = dict(db.execute(
            "SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = %s",
            (table,)).fetchall())
        assert cols, table
        assert not {"name", "phone", "nombre", "telefono", "chat_id", "from_id"} & set(cols), (table, cols)
        for c in ("name_enc", "phone_enc"):
            if c in cols:
                assert cols[c] == "bytea", (table, c)
    notice_cols = {r[0] for r in db.execute(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'agenda_contact_notices'")}
    assert not {"name_enc", "phone_enc"} & notice_cols  # a notice never carries name or phone


def test_agenda_appointments_keeps_its_shape(db):
    cols = [r[0] for r in db.execute(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'agenda_appointments' "
        "ORDER BY ordinal_position")]
    assert cols == ["id", "subject", "type_code", "starts_at", "ends_at", "professional", "room", "status", "channel",
                    "created_at", "during", "cancelled_at", "replaced_by", "attendance_confirmed_at"]


# --- The step (PC3, PC6–PC10) --------------------------------------------------------------------------

def test_start_opens_a_name_step_and_pending_shows_no_data(db):
    assert start(db) == "started"
    assert pending(db) == [("name", 0, "limpieza", SLOT)]
    assert pending(db, B) == []


def test_name_then_phone_are_stored_only_encrypted(db):
    start(db)
    assert step(db, "name", NAME) == ("stored", None, None)
    assert pending(db) == [("phone", 0, "limpieza", SLOT)]
    assert step(db, "phone", PHONE) == ("ready", NAME, PHONE)
    assert pending(db) == []  # 'ready' is not a step that waits for a text
    raw = db.execute("SELECT encode(name_enc, 'escape'), encode(phone_enc, 'escape') FROM agenda_contact_pending "
                     "WHERE subject = agenda_subject(%s)", (A,)).fetchone()
    assert NAME not in raw[0] and PHONE not in raw[1]


def test_a_rejection_counts_and_an_invalid_value_is_never_stored(db):
    start(db)
    assert step(db, "name", None, 1) == ("retry", None, None)
    assert pending(db) == [("name", 1, "limpieza", SLOT)]
    assert step(db, "name", None, 3)[0] == "invalid"  # the third rejection drops the step in A, not here
    assert step(db, "name", " " + NAME)[0] == "invalid"  # citas.js trims first
    assert step(db, "name", "x" * 61)[0] == "invalid"
    assert step(db, "name", NAME)[0] == "stored"
    for bad in ("12345678", "612 345 678", "6+12345678", "+1234567890123456", "abc456789"):
        assert step(db, "phone", bad)[0] == "invalid", bad
    assert pending(db) == [("phone", 0, "limpieza", SLOT)]


def test_a_field_that_is_not_the_current_step_is_expired(db):
    start(db)
    assert step(db, "phone", PHONE)[0] == "expired"
    assert step(db, "name", NAME, who=B)[0] == "expired"


def test_a_step_lasts_15_minutes(db):
    start(db)
    assert pending(db, now=NOW + timedelta(minutes=14)) == [("name", 0, "limpieza", SLOT)]
    assert pending(db, now=NOW + timedelta(minutes=15)) == []
    assert step(db, "name", NAME, now=NOW + timedelta(minutes=16))[0] == "expired"


def test_a_new_start_replaces_the_old_step(db):
    ready(db)
    start(db, start_at=at(TUE, "09:00"))
    assert pending(db) == [("name", 0, "limpieza", at(TUE, "09:00"))]


def test_drop_removes_the_step(db):
    start(db)
    assert one(db, "SELECT contact_drop(%s)", A) is True
    assert pending(db) == []
    assert one(db, "SELECT contact_drop(%s)", A) is False


# --- Booking (PC11) ---------------------------------------------------------------------------------------

def test_booking_with_the_contact_moves_it_to_the_appointment(db):
    ready(db)
    result, reason, appointment_id, starts_at, ends_at, code, name, phone = book(db)
    assert (result, starts_at, ends_at) == ("booked", SLOT, SLOT_END)
    assert CODE.match(code) and (name, phone) == (NAME, PHONE)
    assert contacts_of(db) == [(appointment_id, code, SLOT_END + timedelta(days=7))]
    assert one(db, "SELECT count(*) FROM agenda_contact_pending WHERE subject = agenda_subject(%s)", A) == 0
    raw = db.execute("SELECT encode(name_enc, 'escape'), encode(phone_enc, 'escape') FROM agenda_contacts WHERE code = %s",
                     (code,)).fetchone()
    assert NAME not in raw[0] and PHONE not in raw[1]


def test_a_failed_booking_keeps_no_contact(db):
    assert book(db, who=B)[0] == "booked"  # B takes the only hygienist at 9:00, anonymous
    ready(db)
    result, *_rest, code, name, phone = book(db)
    assert result == "taken" and (code, name, phone) == (None, None, None)
    assert contacts_of(db) == []
    assert one(db, "SELECT count(*) FROM agenda_contact_pending WHERE subject = agenda_subject(%s)", A) == 0


def test_an_expired_or_other_slot_step_books_anonymous(db):
    ready(db)
    later = NOW + timedelta(minutes=20)
    result, *_rest, code, name, phone = book(db, now=later)
    assert result == "booked" and (code, name, phone) == (None, None, None)
    assert contacts_of(db) == []


def test_codes_are_unique(db):
    codes = set()
    for i, who in enumerate(FAKE_IDS[:4]):
        slot = at(MON + timedelta(days=i), "09:00")
        ready(db, who, slot)
        codes.add(book(db, who, slot)[5])
    assert len(codes) == 4 and all(CODE.match(c) for c in codes)


# --- Lifecycle (PC14–PC17) --------------------------------------------------------------------------------

def test_a_cancel_deletes_the_contact_and_leaves_one_notice(db):
    ready(db)
    code = book(db)[5]
    assert db.execute("SELECT result FROM agenda_cancel_at(%s, %s, %s)", (A, SLOT, NOW)).fetchone()[0] == "cancelled"
    assert contacts_of(db) == []
    assert notices(db) == [(code, "cancelled", None)]
    assert notices(db) == []  # taken once


def test_a_move_keeps_the_contact_on_the_new_appointment(db):
    ready(db)
    code = book(db)[5]
    new = at(TUE, "09:00")
    assert db.execute("SELECT result FROM agenda_move_at(%s, %s, %s, %s)", (A, SLOT, new, NOW)).fetchone()[0] == "moved"
    (appointment_id, kept, delete_after), = contacts_of(db)
    assert kept == code and delete_after == at(TUE, "09:45") + timedelta(days=7)
    assert one(db, "SELECT starts_at FROM agenda_appointments WHERE id = %s", appointment_id) == new
    assert notices(db) == [(code, "moved", new)]


def test_an_anonymous_cancel_leaves_no_notice(db):
    assert book(db)[0] == "booked"
    db.execute("SELECT agenda_cancel_at(%s, %s, %s)", (A, SLOT, NOW))
    assert notices(db) == []


def test_forget_deletes_every_contact_and_step_but_keeps_the_appointments(db):
    ready(db)
    book(db)
    start(db, start_at=at(TUE, "09:00"))
    assert one(db, "SELECT contact_forget(%s)", A) == 1
    assert contacts_of(db) == [] and pending(db) == []
    assert one(db, "SELECT count(*) FROM agenda_appointments WHERE subject = agenda_subject(%s) AND status = 'booked'", A) == 1


def test_the_contact_goes_7_days_after_the_appointment(db):
    ready(db)
    book(db)
    deadline = SLOT_END + timedelta(days=7)
    db.execute("SELECT contact_purge_at(%s)", (deadline - timedelta(minutes=1),))
    assert len(contacts_of(db)) == 1
    db.execute("SELECT contact_purge_at(%s)", (deadline,))
    assert contacts_of(db) == []


def test_reminder_claim_due_also_purges_the_contacts(db):
    ready(db)
    book(db)
    db.execute("SELECT * FROM reminder_claim_due_at(%s, %s, %s)", (0, VERSION, SLOT_END + timedelta(days=8)))
    assert contacts_of(db) == []


def test_the_public_functions_exist(db):
    for fn in ("contact_start", "contact_pending", "contact_step", "contact_book", "contact_drop",
               "contact_notices_take", "contact_forget", "contact_purge"):
        assert _has(db, fn), fn


def test_reapplying_the_schema_keeps_the_contact_data(db):
    ready(db)
    code = book(db)[5]
    apply_schema(db)
    apply_schema(db)
    assert [c[1] for c in contacts_of(db)] == [code]
