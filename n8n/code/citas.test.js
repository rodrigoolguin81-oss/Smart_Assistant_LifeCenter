// SPEC-007 tests for n8n/code/citas.js (specs/008-booking/plan.md Step 1), extended by SPEC-008
// (specs/009-move-cancel/plan.md Step 1: moving and cancelling).
// Run: node n8n/code/citas.test.js   — no dependencies; exits non-zero on any failure.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const SOURCE_PATH = path.join(__dirname, 'citas.js');
const DATASET_PATH = path.join(ROOT, 'evals', 'booking_phrases.yaml');
const CHANGE_DATASET_PATH = path.join(ROOT, 'evals', 'change_phrases.yaml');
const EXPORT_PATH = path.join(ROOT, 'n8n', 'workflows', 'lifecenter-telegram-demo.json');
// SPEC-008 M4 adds «Componer retirada», which also carries citas.js.
const NODE_NAMES = ['¿Es una reserva?', 'Preparar reserva', 'Componer reserva', 'Componer retirada',
  'Mensaje para el grupo']; // SPEC-012 PC12

// Spec texts (spec.md "Fixed texts", approved 2026-11-22), typed here independently of the source.
const T = {
  TYPE_MENU: '¿Qué tipo de cita quieres?',
  REQUEST_ONLY: 'Ese tratamiento necesita una valoración previa en la clínica. Puedo reservarte una primera visita, o puedes hablar con recepción.',
  SLOTS: 'Estos son los primeros huecos para {tipo}:',
  MORE_SLOTS: 'Estos son los siguientes huecos para {tipo}:', // human, R6 (2026-11-22)
  NO_SLOTS: 'Ahora mismo no hay huecos libres para {tipo} en los próximos 30 días. Llama a recepción para buscar otra fecha.',
  CONFIRM: 'Vas a reservar {tipo} el {fecha} a las {hora}. ¿Lo confirmo?',
  // SPEC-008 Q11 (human, 2026-11-23): «llama a recepción» goes, the «Cambiar» and «Anular» buttons replace it.
  BOOKED: 'Hecho: tienes {tipo} el {fecha} a las {hora}.',
  TAKEN: 'Ese hueco se acaba de ocupar. Estos son los siguientes:',
  UNAVAILABLE: 'Ese hueco ya no está disponible. Estos son los siguientes:',
  LIMIT: 'Ya tienes {tipo} el {fecha} a las {hora}. Solo se puede tener una cita reservada por el bot.',
  MY_APPOINTMENT: 'Tu próxima cita: {tipo} el {fecha} a las {hora}.',
  NO_APPOINTMENT: 'No tienes ninguna cita reservada. Escribe /cita para pedir una.',
  ERROR: 'Ahora mismo no puedo responder. ¿Quieres que pase tu consulta a recepción?', // CHG-001 D7
  // --- SPEC-008 (spec "Fixed texts", human 2026-11-23) ---
  CANCEL_CONFIRM: '¿Seguro que quieres anular {tipo} del {fecha} a las {hora}?',
  CANCELLED: 'Hecho: he anulado {tipo} del {fecha} a las {hora}. Si quieres otra, escribe /cita.',
  CANCELLED_NO_CONSENT: 'Hecho: he anulado {tipo} del {fecha} a las {hora}.',
  MOVE_SLOTS: '¿A cuándo quieres cambiar {tipo} del {fecha} a las {hora}? Estos son los primeros huecos:',
  MOVE_MORE_SLOTS: 'Estos son los siguientes huecos:',
  MOVE_CONFIRM: 'Vas a cambiar {tipo} del {fecha} a las {hora} al {fecha_nueva} a las {hora_nueva}. ¿Lo confirmo?',
  MOVED: 'Hecho: tu cita pasa al {fecha_nueva} a las {hora_nueva}. La anterior queda anulada.', // human, M1 review
  MOVE_TAKEN: 'Ese hueco se acaba de ocupar. Tu cita del {fecha} a las {hora} sigue igual. Estos son los siguientes:',
  MOVE_UNAVAILABLE: 'Ese hueco ya no está disponible. Tu cita del {fecha} a las {hora} sigue igual. Estos son los siguientes:',
  MOVE_NO_SLOTS: 'Ahora mismo no hay otros huecos para {tipo} en los próximos 30 días. Tu cita sigue igual. Llama a recepción para buscar otra fecha.',
  TOO_LATE: 'Tu cita es en menos de {plazo}. Para cambiarla o anularla, llama a recepción.',
  NOT_ACTIVE: 'Esa cita ya no está activa.',
  KEPT: 'De acuerdo, mantengo tu cita.',
  REVOKED_APPOINTMENT: 'Sigues teniendo {tipo} el {fecha} a las {hora}. Si no vas a ir, puedes anularla aquí o llamar a recepción.', // human, M1 review
  REVOKED_LOOKUP_FAILED: 'Si tenías una cita reservada, se mantiene; para anularla, llama a recepción.', // human, spec review
  // --- SPEC-009 (spec "Fixed texts", approved 2026-11-23) ---
  REMINDER_OFFER: '¿Quieres que te recuerde la cita el día antes por aquí?',
  REMINDER_SET: 'De acuerdo, te la recordaré el día antes.',
  REMINDER_OFF: 'De acuerdo, no te enviaré recordatorio.',
  REMINDER_ON_LINE: 'Te recordaré la cita el día antes.',
  ATTENDANCE: 'Gracias, te esperamos.',
  REMINDER_WITHDRAWN: 'No te enviaré recordatorios.',
  // --- SPEC-012 (spec "Fixed texts", verified by the human 2026-11-30) ---
  // Changed by the human at W5 (2026-12-01): a shorter offer.
  CONTACT_OFFER: '¿Quieres dar tu nombre y teléfono a la clínica para esta cita? Los guardarán cifrados 7 días, o antes si la anulas o escribes /privacidad.',
  ASK_NAME: 'Escribe tu nombre y apellidos.',
  ASK_PHONE: 'Escribe tu teléfono, solo con números (y + delante si es de otro país).',
  RETRY_NAME: 'No he podido leer el nombre. Escríbelo otra vez (hasta 60 caracteres).',
  RETRY_PHONE: 'No he podido leer el teléfono. Escríbelo otra vez, solo con números.',
  CONTACT_GAVE_UP: 'No pasa nada: si quieres, reservo la cita sin tus datos.',
  CONTACT_LINE: 'A nombre de {nombre} · {telefono}.',
  RECEPTION_CONTACT: '[{codigo}] Cita {dd/mm} {hh:mm} · {nombre} · {telefono}',
  RECEPTION_MOVED: '[{codigo}] Cita movida al {dd/mm} a las {hh:mm}.',
  RECEPTION_CANCELLED: '[{codigo}] Cita anulada.',
};
const LABELS = {
  pedir: 'Pedir cita', mas: 'Ver más', confirmar: 'Confirmar', otroHueco: 'Elegir otro hueco',
  otroTratamiento: 'Otro tratamiento', recepcion: 'Hablar con recepción', primeraVisita: 'Primera visita',
  // SPEC-008
  cambiar: 'Cambiar', anular: 'Anular', siAnular: 'Sí, anular', mantener: 'Mantener mi cita',
  confirmarCambio: 'Confirmar cambio', anularMiCita: 'Anular mi cita',
  // SPEC-009
  siRecuerda: 'Sí, recuérdamela', noGracias: 'No, gracias', recordarme: 'Recordármela el día antes',
  quitarRecordatorio: 'No quiero recordatorio',
  // SPEC-012
  darDatos: 'Sí, darlos', sinDatos: 'No, sin datos',
};

// --- Load the paste-ready source the same way n8n runs it: as a plain script body. ---
const source = fs.readFileSync(SOURCE_PATH, 'utf8').replace(/\r\n/g, '\n');
const EXPORTED = ['TEXTS', 'LABELS', 'TYPE_NAMES', 'BOOKABLE_TYPES', 'REQUEST_ONLY_TYPES', 'encodeSlot', 'decodeSlot',
  'cb', 'parseBookingCallback', 'detectBookingPhrase', 'bookingPhraseFor', 'shortLabel', 'longDate', 'hourOf', 'prepare', 'compose',
  'toTelegramKeyboard',
  // SPEC-008
  'changeCb', 'detectChangePhrase', 'textIntentFor', 'plazoText', 'revokedReply',
  // SPEC-012
  'CONTACT_TEXT_VERSION', 'cleanPhone', 'validName', 'validPhone', 'contactInput', 'groupContactText',
  'groupMovedText', 'groupCancelledText'];
const M = new Function(
  source + '\nreturn {' + EXPORTED.map((n) => `${n}: typeof ${n} === 'undefined' ? undefined : ${n}`).join(', ') + '};',
)();

let failures = 0;
function check(name, fn) {
  try { fn(); } catch (e) { failures++; console.log(`FAIL ${name}: ${e.message}`); }
}
function eq(actual, expected, what) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${what}: expected ${b}, got ${a}`);
}
function requireFn(name) {
  if (typeof M[name] !== 'function') throw new Error(`${name} is not implemented in citas.js`);
  return M[name];
}

// --- Fixed data: "now" is Friday 4 Dec 2026, 07:00 Madrid; slots on Monday 7 and Tuesday 8 ---
const NOW = '2026-12-04T06:00:00.000Z';
const S1 = '2026-12-07T08:00:00.000Z'; // lun 7 dic 9:00 Madrid (UTC+1)
const S2 = '2026-12-07T15:00:00.000Z'; // lun 7 dic 16:00
const S3 = '2026-12-08T08:00:00.000Z'; // mar 8 dic 9:00
const end = (iso, min) => new Date(Date.parse(iso) + min * 60000).toISOString();
const code = (iso) => Math.round(Date.parse(iso) / 60000).toString(36); // independent of the source
const slot = (iso, min = 45) => ({ starts_at: iso, ends_at: end(iso, min) });
const btn = (text, data) => ({ text, data });
const RECEPCION = [btn(LABELS.recepcion, 'handoff')];
// SPEC-008 MC1: every message that shows the current appointment gets «Cambiar» · «Anular» · «Hablar con recepción».
const CHANGE_ROWS = (start) => [[btn(LABELS.cambiar, `bk:x:${code(start)}`)], [btn(LABELS.anular, `bk:a:${code(start)}`)], RECEPCION];
const MENU_ROWS = [
  [btn('Revisión', 'bk:t:revision')], [btn('Limpieza', 'bk:t:limpieza')], [btn('Primera visita', 'bk:t:primera_visita')],
  [btn(LABELS.otroTratamiento, 'bk:o')], RECEPCION,
];
const SLOT_ROWS = (type, slots) => [
  ...slots.map((s) => [btn(s.label, `bk:s:${type}:${code(s.iso)}`)]),
  [btn(LABELS.mas, `bk:m:${type}:${code(slots[slots.length - 1].iso)}`)],
  RECEPCION,
];
const THREE = [
  { iso: S1, label: 'lun 7 dic · 9:00' }, { iso: S2, label: 'lun 7 dic · 16:00' }, { iso: S3, label: 'mar 8 dic · 9:00' },
];

// === Texts and labels ===

check('fixed texts', () => {
  for (const [k, v] of Object.entries(T)) eq((M.TEXTS || {})[k], v, `TEXTS.${k}`);
});
check('button labels', () => eq(M.LABELS, LABELS, 'LABELS'));
check('types', () => {
  eq(M.TYPE_NAMES, { revision: 'Revisión', limpieza: 'Limpieza', primera_visita: 'Primera visita',
    blanqueamiento: 'Blanqueamiento', tratamiento_largo: 'Implantes, ortodoncia u otro tratamiento largo' }, 'TYPE_NAMES');
  eq(M.BOOKABLE_TYPES, ['revision', 'limpieza', 'primera_visita'], 'BOOKABLE_TYPES');
  eq(M.REQUEST_ONLY_TYPES, ['blanqueamiento', 'tratamiento_largo'], 'REQUEST_ONLY_TYPES');
});

// === Callback codec (BK12, BK13) ===

check('slot codec round trip', () => {
  const enc = requireFn('encodeSlot');
  const dec = requireFn('decodeSlot');
  for (const iso of [S1, '2027-03-29T07:00:00.000Z', '2084-12-31T23:45:00.000Z', '2099-06-01T10:15:00.000Z']) {
    eq(enc(iso), code(iso), `encode ${iso}`);
    eq(dec(enc(iso)), iso, `decode ${iso}`);
  }
  eq(dec('ZZ!'), null, 'garbage');
  eq(dec(''), null, 'empty');
});
check('every callback fits in 64 bytes (BK12)', () => {
  const make = requireFn('cb');
  const far = '2099-12-31T23:45:00.000Z';
  const all = ['menu', 'other'].map((k) => make(k));
  for (const t of Object.keys(M.TYPE_NAMES || {})) {
    all.push(make('type', t), make('retry', t));
    for (const k of ['slot', 'confirm', 'more']) all.push(make(k, t, far));
  }
  for (const d of all) {
    const n = Buffer.byteLength(String(d), 'utf8');
    if (n < 1 || n > 64) throw new Error(`"${d}" is ${n} bytes`);
  }
  eq(make('confirm', 'limpieza', S1), `bk:c:limpieza:${code(S1)}`, 'confirm format');
  eq(make('menu'), 'bk:menu', 'menu');
  eq(make('other'), 'bk:o', 'other');
  eq(make('type', 'revision'), 'bk:t:revision', 'type');
  eq(make('retry', 'revision'), 'bk:r:revision', 'retry');
  eq(make('more', 'limpieza', S3), `bk:m:limpieza:${code(S3)}`, 'more');
  eq(make('slot', 'limpieza', S1), `bk:s:limpieza:${code(S1)}`, 'slot');
});
check('parseBookingCallback', () => {
  const p = requireFn('parseBookingCallback');
  eq(p('bk:menu'), { step: 'menu', type: null, start: null }, 'menu');
  eq(p('bk:o'), { step: 'other', type: null, start: null }, 'other');
  eq(p('bk:t:limpieza'), { step: 'type', type: 'limpieza', start: null }, 'type');
  eq(p('bk:t:blanqueamiento'), { step: 'type', type: 'blanqueamiento', start: null }, 'request-only type');
  eq(p(`bk:s:limpieza:${code(S1)}`), { step: 'slot', type: 'limpieza', start: S1 }, 'slot');
  eq(p(`bk:c:revision:${code(S2)}`), { step: 'confirm', type: 'revision', start: S2 }, 'confirm');
  eq(p(`bk:m:limpieza:${code(S3)}`), { step: 'more', type: 'limpieza', start: S3 }, 'more');
  eq(p('bk:r:primera_visita'), { step: 'retry', type: 'primera_visita', start: null }, 'retry');
  const bad = { step: 'malformed', type: null, start: null };
  for (const d of ['bk:', 'bk:x', 'bk:t:no_existe', 'bk:s:limpieza', 'bk:s:limpieza:@@', `bk:c:no_existe:${code(S1)}`,
    `bk:s:blanqueamiento:${code(S1)}`, 'bk:t:limpieza:extra', 'handoff', '', undefined]) eq(p(d), bad, `malformed ${d}`);
});

// === Phrase detector (BK3, BK4; Decisions Q2) ===

function readDataset(file) {
  const items = [];
  fs.readFileSync(file, 'utf8').split(/\r?\n/).forEach((line, i) => {
    const n = i + 1;
    if (/^\s*(#.*)?$/.test(line)) return;
    let m;
    if ((m = /^- text: "((?:[^"\\]|\\.)*)"$/.exec(line))) items.push({ text: m[1], line: n });
    else if ((m = /^ {2}expected: (booking|change|none)$/.exec(line)) && items.length) items[items.length - 1].expected = m[1];
    else if ((m = /^ {2}type: (revision|limpieza|primera_visita|request_only)$/.exec(line)) && items.length) items[items.length - 1].type = m[1];
    else throw new Error(`${path.basename(file)}:${n}: unexpected line: ${line}`);
  });
  for (const it of items) if (!it.expected) throw new Error(`line ${it.line}: missing expected`);
  return items;
}
const dataset = readDataset(DATASET_PATH);
const positives = dataset.filter((d) => d.expected === 'booking');
const negatives = dataset.filter((d) => d.expected === 'none');
check('dataset shape', () => {
  if (positives.length < 20 || negatives.length < 20) throw new Error(`${positives.length} positives, ${negatives.length} negatives`);
  for (const must of ['tengo una cita el lunes', '¿cuánto cuesta una cita?', 'cancelar mi cita', 'cambiar mi cita']) {
    if (!negatives.some((d) => d.text === must)) throw new Error(`missing negative «${must}»`);
  }
});
let phraseReport = null;
check('detectBookingPhrase over the dataset (every positive, 0 negatives)', () => {
  const detect = requireFn('detectBookingPhrase');
  const fn = [];
  const fp = [];
  const wrongType = [];
  for (const d of dataset) {
    const r = detect(d.text);
    if (!r || typeof r.match !== 'boolean') throw new Error(`line ${d.line}: result must be { match, type, requestOnly }`);
    if (d.expected === 'booking' && !r.match) fn.push(d);
    if (d.expected === 'none' && r.match) fp.push(d);
    if (d.expected === 'booking' && r.match) {
      const got = r.requestOnly ? 'request_only' : r.type;
      if ((d.type || null) !== (got || null)) wrongType.push(`${d.text} → ${got}`);
    }
  }
  phraseReport = { fn, fp, wrongType };
  const msgs = [];
  if (fn.length) msgs.push(`missed: ${fn.map((d) => d.text).join(' | ')}`);
  if (fp.length) msgs.push(`false positives: ${fp.map((d) => d.text).join(' | ')}`);
  if (wrongType.length) msgs.push(`wrong type: ${wrongType.join(' | ')}`);
  if (msgs.length) throw new Error(msgs.join('; '));
});

// === Order: an urgency always wins over a booking phrase (BK2; human, 2026-11-22) ===
// Runs the real urgencias.js with its node wiring, then the check "¿Es una reserva?" does in A.
const urgSource = fs.readFileSync(path.join(__dirname, 'urgencias.js'), 'utf8').replace(/\r\n/g, '\n');
const U = new Function(urgSource + '\nreturn { detectUrgency, composeUrgencyReply };')();
const wiredUrgency = (question) => {
  const r = U.detectUrgency(question);
  return r.level === 'none' ? { question, urgency_level: 'none' }
    : { text: U.composeUrgencyReply(r.level), handoff: true, reason: 'urgency', urgency_level: r.level, matched: r.matched };
};
check('an urgency always wins over a booking phrase', () => {
  const forA = requireFn('bookingPhraseFor');
  const mixed = ['quiero cita, me sangra mucho la encía', 'necesito una cita urgente, se me ha hinchado la cara',
    'quiero pedir cita, me duele muchísimo una muela', 'dame cita, se me ha roto un diente'];
  const wrong = [];
  for (const text of mixed) {
    const urgency = wiredUrgency(text);
    if (urgency.urgency_level === 'none') { wrong.push(`detector missed the urgency in «${text}»`); continue; }
    if (!requireFn('detectBookingPhrase')(text).match) wrong.push(`«${text}» should look like a booking phrase on its own`);
    if (forA(text, urgency).match) wrong.push(`«${text}» went to booking despite the urgency`);
  }
  if (wrong.length) throw new Error(wrong.join('; '));
  eq(forA('quiero pedir cita', wiredUrgency('quiero pedir cita')), { match: true, type: null, requestOnly: false }, 'no urgency → booking');
  eq(forA('quiero pedir cita', null), { match: true, type: null, requestOnly: false }, 'urgency not run → phrase only');
});

// === Madrid dates (Q15), including both DST changes ===

check('shortLabel, longDate and hourOf in Europe/Madrid', () => {
  const s = requireFn('shortLabel');
  const l = requireFn('longDate');
  const h = requireFn('hourOf');
  eq(s(S1), 'lun 7 dic · 9:00', 'Monday morning');
  eq(s(S2), 'lun 7 dic · 16:00', 'Monday afternoon');
  eq(s('2027-03-26T08:00:00.000Z'), 'vie 26 mar · 9:00', 'Friday before the March change (UTC+1)');
  eq(s('2027-03-29T07:00:00.000Z'), 'lun 29 mar · 9:00', 'Monday after the March change (UTC+2)');
  eq(s('2027-10-29T07:00:00.000Z'), 'vie 29 oct · 9:00', 'Friday before the October change (UTC+2)');
  eq(s('2027-11-01T08:00:00.000Z'), 'lun 1 nov · 9:00', 'Monday after the October change (UTC+1)');
  eq(s('2026-12-12T09:00:00.000Z'), 'sáb 12 dic · 10:00', 'Saturday, accent');
  eq(s('2026-12-09T11:45:00.000Z'), 'mié 9 dic · 12:45', 'Wednesday, accent');
  eq(l(S1, NOW), 'lunes 7 de diciembre', 'same year');
  eq(l('2027-01-04T08:00:00.000Z', NOW), 'lunes 4 de enero de 2027', 'next year');
  eq(l('2026-12-12T09:00:00.000Z', NOW), 'sábado 12 de diciembre', 'sábado');
  eq(h(S1), '9:00', 'hour');
  eq(h(S2), '16:00', 'afternoon hour');
  eq(h('2026-12-07T08:45:00.000Z'), '9:45', 'minutes');
});

// === prepare: which step and which query (BK1, BK5, BK9–BK16, BK18) ===

const cmd = (data) => ({ kind: 'booking_command', data });
const bk = (data) => ({ kind: 'booking_button', data });
const P = (step, query, extra = {}) => ({ step, query, type: null, from: null, start: null, requestOnly: false, ...extra });
const PREPARE_CASES = [
  ['/cita', cmd('cita'), null, P('cita', 'agenda', { from: NOW })],
  ['/micita', cmd('micita'), null, P('micita', 'agenda', { from: NOW })],
  ['phrase, no type', { kind: 'text' }, { match: true, type: null, requestOnly: false }, P('cita', 'agenda', { from: NOW })],
  ['phrase with a type', { kind: 'text' }, { match: true, type: 'limpieza', requestOnly: false }, P('cita', 'agenda', { type: 'limpieza', from: NOW })],
  ['phrase, request only', { kind: 'text' }, { match: true, type: null, requestOnly: true }, P('cita', 'agenda', { from: NOW, requestOnly: true })],
  ['«Pedir cita» (bk:menu)', bk('bk:menu'), null, P('cita', 'agenda', { from: NOW })],
  ['type', bk('bk:t:limpieza'), null, P('slots', 'agenda', { type: 'limpieza', from: NOW })],
  ['request-only type', bk('bk:t:blanqueamiento'), null, P('request_only', 'none')],
  ['«Otro tratamiento»', bk('bk:o'), null, P('request_only', 'none')],
  ['slot → the contact offer, no query (SPEC-012 PC1)', bk(`bk:s:limpieza:${code(S1)}`), null, P('contact_offer', 'none', { type: 'limpieza', start: S1 })],
  ['confirm → book', bk(`bk:c:limpieza:${code(S1)}`), null, P('book', 'book', { type: 'limpieza', start: S1 })],
  ['«Ver más» → after the last slot', bk(`bk:m:limpieza:${code(S3)}`), null, P('more', 'agenda', { type: 'limpieza', from: end(S3, 1) })],
  ['«Elegir otro hueco» → from now', bk('bk:r:revision'), null, P('slots', 'agenda', { type: 'revision', from: NOW })],
  ['malformed → menu, no query', bk('bk:zz'), null, P('menu', 'none')],
];
check('prepare', () => {
  const prepare = requireFn('prepare');
  const wrong = [];
  for (const [name, route, phrase, expected] of PREPARE_CASES) {
    let got;
    try { got = prepare(route, phrase, NOW); } catch (e) { got = `throws: ${e.message}`; }
    if (JSON.stringify(got) !== JSON.stringify(expected)) wrong.push(`  ${name}\n    expected ${JSON.stringify(expected)}\n    got      ${JSON.stringify(got)}`);
  }
  if (wrong.length) throw new Error(`${wrong.length}/${PREPARE_CASES.length} cases wrong:\n${wrong.join('\n')}`);
});
check('prepare refuses routes that are not booking steps', () => {
  const prepare = requireFn('prepare');
  let threw = false;
  try { prepare({ kind: 'start' }, null, NOW); } catch (e) { threw = true; }
  if (!threw) throw new Error('prepare() must throw for a non-booking route');
});

// === compose: text and keyboard for every result (BK9–BK20) ===

const MY = { type_code: 'limpieza', starts_at: S1, ends_at: end(S1, 45) }; // agenda_my_next (spec BK19)
const fill = (t, vars) => Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, v), t);
const FECHA = { fecha: 'lunes 7 de diciembre', hora: '9:00' };
const C = (text, rows) => ({ text, rows });
const slotsView = (type, phrase, slots) => C(fill(T.SLOTS, { tipo: phrase }), SLOT_ROWS(type, slots));
const COMPOSE_CASES = [
  ['/cita, no appointment → menu', P('cita', 'agenda'), { agenda: { my_next: null, slots: null } }, C(T.TYPE_MENU, MENU_ROWS)],
  ['/cita, has one → limit (BK1)', P('cita', 'agenda'), { agenda: { my_next: MY, slots: null } },
    C(fill(T.LIMIT, { tipo: 'una limpieza', ...FECHA }), CHANGE_ROWS(S1))],
  ['phrase with a type → slots', P('cita', 'agenda', { type: 'limpieza' }), { agenda: { my_next: null, slots: THREE.map((s) => slot(s.iso)) } },
    slotsView('limpieza', 'una limpieza', THREE)],
  ['phrase, request only → request text', P('cita', 'agenda', { requestOnly: true }), { agenda: { my_next: null, slots: null } },
    C(T.REQUEST_ONLY, [[btn(LABELS.primeraVisita, 'bk:t:primera_visita')], RECEPCION])],
  ['/micita, has one', P('micita', 'agenda'), { agenda: { my_next: MY, slots: null } },
    C(fill(T.MY_APPOINTMENT, { tipo: 'una limpieza', ...FECHA }), CHANGE_ROWS(S1))],
  ['/micita, none', P('micita', 'agenda'), { agenda: { my_next: null, slots: null } },
    C(T.NO_APPOINTMENT, [[btn(LABELS.pedir, 'bk:menu')], RECEPCION])],
  ['type → 3 slots, «Ver más», reception (BK11)', P('slots', 'agenda', { type: 'limpieza' }), { agenda: { my_next: null, slots: THREE.map((s) => slot(s.iso)) } },
    slotsView('limpieza', 'una limpieza', THREE)],
  ['«Ver más» → the next slots, with its own text (R6)', P('more', 'agenda', { type: 'limpieza' }), { agenda: { my_next: null, slots: [slot(S2), slot(S3)] } },
    C(fill(T.MORE_SLOTS, { tipo: 'una limpieza' }), SLOT_ROWS('limpieza', [THREE[1], THREE[2]]))],
  ['«Ver más», nothing left → no slots', P('more', 'agenda', { type: 'limpieza' }), { agenda: { my_next: null, slots: [] } },
    C(fill(T.NO_SLOTS, { tipo: 'una limpieza' }), [RECEPCION])],
  ['«Ver más», but already has one → limit', P('more', 'agenda', { type: 'limpieza' }), { agenda: { my_next: MY, slots: [slot(S2)] } },
    C(fill(T.LIMIT, { tipo: 'una limpieza', ...FECHA }), CHANGE_ROWS(S1))],
  ['type → 1 slot', P('slots', 'agenda', { type: 'revision' }), { agenda: { my_next: null, slots: [slot(S2, 30)] } },
    slotsView('revision', 'una revisión', [THREE[1]])],
  ['type → no slots', P('slots', 'agenda', { type: 'primera_visita' }), { agenda: { my_next: null, slots: [] } },
    C(fill(T.NO_SLOTS, { tipo: 'una primera visita' }), [RECEPCION])],
  ['type, but already has one → limit', P('slots', 'agenda', { type: 'limpieza' }), { agenda: { my_next: MY, slots: [slot(S1)] } },
    C(fill(T.LIMIT, { tipo: 'una limpieza', ...FECHA }), CHANGE_ROWS(S1))],
  ['request only', P('request_only', 'none'), {}, C(T.REQUEST_ONLY, [[btn(LABELS.primeraVisita, 'bk:t:primera_visita')], RECEPCION])],
  ['malformed → menu', P('menu', 'none'), {}, C(T.TYPE_MENU, MENU_ROWS)],
  ['slot → confirmation (BK15)', P('confirm', 'none', { type: 'limpieza', start: S1 }), {},
    C(fill(T.CONFIRM, { tipo: 'una limpieza', ...FECHA }),
      [[btn(LABELS.confirmar, `bk:c:limpieza:${code(S1)}`)], [btn(LABELS.otroHueco, 'bk:r:limpieza')]])],
  // SPEC-009 RM1: more than 3 hours ahead, so «Hecho: tienes…» also asks about the reminder (5 rows).
  ['booked', P('book', 'book', { type: 'limpieza', start: S1 }), { book: { result: 'booked', reason: null, starts_at: S1, ends_at: end(S1, 45), next_slots: null, my_next: null } },
    C(`${fill(T.BOOKED, { tipo: 'una limpieza', ...FECHA })}\n\n${T.REMINDER_OFFER}`,
      [[btn(LABELS.siRecuerda, `bk:ry:${code(S1)}`)], [btn(LABELS.noGracias, `bk:rn:${code(S1)}`)], ...CHANGE_ROWS(S1)])],
  ['taken → next slots', P('book', 'book', { type: 'limpieza', start: S1 }), { book: { result: 'taken', reason: null, next_slots: [slot(S2), slot(S3)], my_next: null } },
    C(T.TAKEN, SLOT_ROWS('limpieza', [THREE[1], THREE[2]]))],
  ['taken, nothing left → no slots', P('book', 'book', { type: 'limpieza', start: S1 }), { book: { result: 'taken', reason: null, next_slots: [], my_next: null } },
    C(fill(T.NO_SLOTS, { tipo: 'una limpieza' }), [RECEPCION])],
  ['invalid (too_soon) → next slots', P('book', 'book', { type: 'revision', start: S1 }), { book: { result: 'invalid', reason: 'too_soon', next_slots: [slot(S2, 30)], my_next: null } },
    C(T.UNAVAILABLE, SLOT_ROWS('revision', [THREE[1]]))],
  ['invalid (request_only) → menu', P('book', 'book', { type: 'revision', start: S1 }), { book: { result: 'invalid', reason: 'request_only', next_slots: null, my_next: null } },
    C(T.TYPE_MENU, MENU_ROWS)],
  ['limit at confirm → existing appointment (BK16, BK17)', P('book', 'book', { type: 'revision', start: S2 }), { book: { result: 'limit', reason: null, next_slots: null, my_next: MY } },
    C(fill(T.LIMIT, { tipo: 'una limpieza', ...FECHA }), CHANGE_ROWS(S1))],
  ['a Neon failure → D7 (BK20)', P('book', 'book', { type: 'limpieza', start: S1 }), { failed: true }, C(T.ERROR, [RECEPCION])],
  ['a Neon failure on the agenda query → D7', P('cita', 'agenda'), { failed: true }, C(T.ERROR, [RECEPCION])],
];
check('compose', () => {
  const compose = requireFn('compose');
  const wrong = [];
  for (const [name, prep, db, expected] of COMPOSE_CASES) {
    let got;
    try { got = compose(prep, db, NOW); } catch (e) { got = `throws: ${e.message}`; }
    if (JSON.stringify(got) !== JSON.stringify(expected)) wrong.push(`  ${name}\n    expected ${JSON.stringify(expected)}\n    got      ${JSON.stringify(got)}`);
  }
  if (wrong.length) throw new Error(`${wrong.length}/${COMPOSE_CASES.length} cases wrong:\n${wrong.join('\n')}`);
});
check('every composed callback fits in 64 bytes', () => {
  const compose = requireFn('compose');
  for (const [, prep, db] of COMPOSE_CASES) {
    for (const row of compose(prep, db, NOW).rows) for (const b of row) {
      if (Buffer.byteLength(b.data, 'utf8') > 64) throw new Error(`"${b.data}" too long`);
    }
  }
});

// =====================================================================================================
// SPEC-008: moving and cancelling (specs/009-move-cancel/spec.md MC1–MC20, MC27–MC29)
// =====================================================================================================

const S4 = '2026-12-09T08:00:00.000Z'; // mié 9 dic 9:00
const SOON = '2026-12-04T07:00:00.000Z'; // vie 4 dic 8:00 Madrid: 1 hour after NOW, inside the 2-hour notice
const MY3 = { type_code: 'limpieza', starts_at: S3, ends_at: end(S3, 45) }; // the appointment after a move
const MY_SOON = { type_code: 'limpieza', starts_at: SOON, ends_at: end(SOON, 45) };
const FECHA3 = { fecha: 'martes 8 de diciembre', hora: '9:00' };

// --- Change callbacks (MC17, spec "Change callbacks"): no type; <start> is always the appointment's ---
check('SPEC-008: change callbacks and the 64-byte limit', () => {
  const c = requireFn('changeCb');
  const far = '2099-12-31T23:45:00.000Z';
  eq(c('view'), 'bk:v', 'view');
  eq(c('keep', S1), `bk:v:${code(S1)}`, 'keep (cancel confirmation)');
  eq(c('cancel_ask', S1), `bk:a:${code(S1)}`, 'Anular');
  eq(c('cancel', S1), `bk:ac:${code(S1)}`, 'Sí, anular');
  eq(c('move', S1), `bk:x:${code(S1)}`, 'Cambiar');
  eq(c('move_more', S1, S3), `bk:xm:${code(S1)}:${code(S3)}`, 'Ver más while moving');
  eq(c('move_slot', S1, S3), `bk:xs:${code(S1)}:${code(S3)}`, 'a slot while moving');
  eq(c('move_confirm', S1, S3), `bk:xc:${code(S1)}:${code(S3)}`, 'Confirmar cambio');
  const all = [c('view'), ...['keep', 'cancel_ask', 'cancel', 'move'].map((k) => c(k, far)),
    ...['move_more', 'move_slot', 'move_confirm'].map((k) => c(k, far, far))];
  for (const d of all) {
    const n = Buffer.byteLength(String(d), 'utf8');
    if (n < 1 || n > 64) throw new Error(`"${d}" is ${n} bytes`);
  }
});
check('SPEC-008: parseBookingCallback reads the change callbacks', () => {
  const p = requireFn('parseBookingCallback');
  const R = (step, start = null, target = null) => ({ step, type: null, start, target });
  eq(p('bk:v'), R('view'), 'bk:v');
  eq(p(`bk:v:${code(S1)}`), R('keep', S1), 'bk:v:<start>');
  eq(p(`bk:a:${code(S1)}`), R('cancel_ask', S1), 'bk:a');
  eq(p(`bk:ac:${code(S1)}`), R('cancel', S1), 'bk:ac');
  eq(p(`bk:x:${code(S1)}`), R('move', S1), 'bk:x');
  eq(p(`bk:xm:${code(S1)}:${code(S3)}`), R('move_more', S1, S3), 'bk:xm');
  eq(p(`bk:xs:${code(S1)}:${code(S3)}`), R('move_slot', S1, S3), 'bk:xs');
  eq(p(`bk:xc:${code(S1)}:${code(S3)}`), R('move_confirm', S1, S3), 'bk:xc');
  const bad = { step: 'malformed', type: null, start: null };
  for (const d of ['bk:a', 'bk:ac', 'bk:x', 'bk:xm', `bk:a:${code(S1)}:${code(S3)}`, `bk:xm:${code(S1)}`, `bk:xc:${code(S1)}`,
    'bk:v:@@', `bk:xs:${code(S1)}:zz!`, 'bk:vv', `bk:ac:limpieza:${code(S1)}`, `bk:x:${code(S1)}:`]) eq(p(d), bad, `malformed ${d}`);
});

// --- Change and cancel phrases (MC4, MC5): a strict list, checked against its own dataset ---
const changeDataset = readDataset(CHANGE_DATASET_PATH);
const changePositives = changeDataset.filter((d) => d.expected === 'change');
const changeNegatives = changeDataset.filter((d) => d.expected === 'none');
check('SPEC-008: change dataset shape', () => {
  if (changePositives.length < 20 || changeNegatives.length < 20) {
    throw new Error(`${changePositives.length} positives, ${changeNegatives.length} negatives`);
  }
  for (const must of ['cancelar mi cita', 'cambiar mi cita', 'necesito mover mi cita al jueves', 'no puedo ir a mi cita']) {
    if (!changePositives.some((d) => d.text === must)) throw new Error(`missing positive «${must}»`);
  }
  for (const must of ['me cambiaron la cita', '¿se puede cancelar sin coste?', '¿cuánto cuesta cancelar?',
    'la cita de mi madre es mañana', '¿a qué hora es mi cita?']) {
    if (!changeNegatives.some((d) => d.text === must)) throw new Error(`missing negative «${must}»`);
  }
});
let changeReport = null;
check('SPEC-008: detectChangePhrase over its dataset (every positive, 0 negatives)', () => {
  const detect = requireFn('detectChangePhrase');
  const fn = changePositives.filter((d) => !detect(d.text).match);
  const fp = changeNegatives.filter((d) => detect(d.text).match);
  changeReport = { fn, fp };
  const msgs = [];
  if (fn.length) msgs.push(`missed: ${fn.map((d) => d.text).join(' | ')}`);
  if (fp.length) msgs.push(`false positives: ${fp.map((d) => d.text).join(' | ')}`);
  if (msgs.length) throw new Error(msgs.join('; '));
});
let crossReport = null;
check('SPEC-008: the two detectors never overlap (the booking dataset is unchanged)', () => {
  const change = requireFn('detectChangePhrase');
  const booking = requireFn('detectBookingPhrase');
  const bookingOnChange = changePositives.filter((d) => booking(d.text).match);
  const changeOnBooking = positives.filter((d) => change(d.text).match);
  crossReport = { bookingOnChange, changeOnBooking };
  const msgs = [];
  if (bookingOnChange.length) msgs.push(`booking detector matched change phrases: ${bookingOnChange.map((d) => d.text).join(' | ')}`);
  if (changeOnBooking.length) msgs.push(`change detector matched booking phrases: ${changeOnBooking.map((d) => d.text).join(' | ')}`);
  if (msgs.length) throw new Error(msgs.join('; '));
});

// --- The order in A (MC3): urgency, then (consent,) then change, then booking, then B ---
check('SPEC-008: textIntentFor — an urgency always wins, change before booking', () => {
  const t = requireFn('textIntentFor');
  const NONE_INTENT = { match: false, intent: null, type: null, requestOnly: false };
  const wrong = [];
  for (const text of ['quiero anular la cita, me sangra mucho la encía', 'necesito cambiar la cita, se me ha hinchado la cara']) {
    const urgency = wiredUrgency(text);
    if (urgency.urgency_level === 'none') { wrong.push(`detector missed the urgency in «${text}»`); continue; }
    if (!requireFn('detectChangePhrase')(text).match) wrong.push(`«${text}» should look like a change phrase on its own`);
    if (JSON.stringify(t(text, urgency)) !== JSON.stringify(NONE_INTENT)) wrong.push(`«${text}» did not go to urgency`);
  }
  if (wrong.length) throw new Error(wrong.join('; '));
  eq(t('cancelar mi cita', wiredUrgency('cancelar mi cita')), { match: true, intent: 'change', type: null, requestOnly: false }, 'change');
  eq(t('quiero cambiar la cita que pedí', null), { match: true, intent: 'change', type: null, requestOnly: false }, 'change before booking');
  eq(t('quiero reservar una limpieza', null), { match: true, intent: 'booking', type: 'limpieza', requestOnly: false }, 'booking');
  eq(t('quiero una cita para un blanqueamiento', null), { match: true, intent: 'booking', type: null, requestOnly: true }, 'booking, request only');
  eq(t('¿cuánto cuesta una limpieza?', null), NONE_INTENT, 'neither → B');
});

// --- {plazo} of TOO_LATE_TEXT, from change_min_lead in minutes (MC19) ---
check('SPEC-008: plazoText', () => {
  const f = requireFn('plazoText');
  eq(f(120), '2 horas', '2 h');
  eq(f(60), '1 hora', '1 h');
  eq(f(1440), '24 horas', '24 h');
  eq(f(90), '90 minutos', '90 min');
});

// --- prepare: the change steps (MC5–MC18); a 4th argument says whether consent is in force ---
const PC = (step, query, extra = {}) => ({ step, query, type: null, from: null, start: null, requestOnly: false,
  target: null, consent: true, ...extra });
const CHANGE_PHRASE = { match: true, intent: 'change', type: null, requestOnly: false };
const CHANGE_PREPARE_CASES = [
  // [name, route, phrase, consent, expected]
  ['a change phrase → the view', { kind: 'text' }, CHANGE_PHRASE, true, PC('view', 'agenda', { from: NOW })],
  ['bk:v → the view', bk('bk:v'), null, true, PC('view', 'agenda', { from: NOW })],
  ['«Mantener mi cita» of the cancel confirmation', bk(`bk:v:${code(S1)}`), null, true, PC('keep', 'agenda', { start: S1, from: NOW })],
  ['«Anular» → its confirmation (checks the appointment)', bk(`bk:a:${code(S1)}`), null, true, PC('cancel_confirm', 'agenda', { start: S1, from: NOW })],
  ['«Sí, anular» → cancel', bk(`bk:ac:${code(S1)}`), null, true, PC('cancel', 'cancel', { start: S1 })],
  ['«Cambiar» → the move slots', bk(`bk:x:${code(S1)}`), null, true, PC('move_slots', 'agenda', { start: S1, from: NOW })],
  ['«Ver más» while moving → after the slot', bk(`bk:xm:${code(S1)}:${code(S3)}`), null, true, PC('move_more', 'agenda', { start: S1, from: end(S3, 1) })],
  ['a slot while moving → its confirmation', bk(`bk:xs:${code(S1)}:${code(S3)}`), null, true, PC('move_confirm', 'agenda', { start: S1, target: S3, from: NOW })],
  ['«Confirmar cambio» → move', bk(`bk:xc:${code(S1)}:${code(S3)}`), null, true, PC('move', 'move', { start: S1, target: S3 })],
  // Without consent (MC10): only these three
  ['no consent: «Anular»', bk(`bk:a:${code(S1)}`), null, false, PC('cancel_confirm', 'agenda', { start: S1, from: NOW, consent: false })],
  ['no consent: «Sí, anular»', bk(`bk:ac:${code(S1)}`), null, false, PC('cancel', 'cancel', { start: S1, consent: false })],
  ['no consent: «Mantener mi cita» → no query', bk(`bk:v:${code(S1)}`), null, false, PC('keep', 'none', { start: S1, consent: false })],
];
check('SPEC-008: prepare, the change steps', () => {
  const prepare = requireFn('prepare');
  const wrong = [];
  for (const [name, route, phrase, consent, expected] of CHANGE_PREPARE_CASES) {
    let got;
    try { got = prepare(route, phrase, NOW, consent); } catch (e) { got = `throws: ${e.message}`; }
    if (JSON.stringify(got) !== JSON.stringify(expected)) wrong.push(`  ${name}\n    expected ${JSON.stringify(expected)}\n    got      ${JSON.stringify(got)}`);
  }
  if (wrong.length) throw new Error(`${wrong.length}/${CHANGE_PREPARE_CASES.length} cases wrong:\n${wrong.join('\n')}`);
});
check('SPEC-008: prepare refuses every other step without consent (MC10)', () => {
  const prepare = requireFn('prepare');
  const leaked = [];
  for (const data of ['bk:v', `bk:x:${code(S1)}`, `bk:xm:${code(S1)}:${code(S3)}`, `bk:xs:${code(S1)}:${code(S3)}`,
    `bk:xc:${code(S1)}:${code(S3)}`, 'bk:menu', 'bk:t:limpieza', `bk:c:limpieza:${code(S1)}`]) {
    let threw = false;
    try { prepare(bk(data), null, NOW, false); } catch (e) { threw = true; }
    if (!threw) leaked.push(data);
  }
  let threw = false;
  try { prepare({ kind: 'text' }, CHANGE_PHRASE, NOW, false); } catch (e) { threw = true; }
  if (!threw) leaked.push('a change phrase');
  if (leaked.length) throw new Error(`allowed without consent: ${leaked.join(', ')}`);
});

// --- compose: every change step and result (MC6–MC18, MC24; spec "Fixed texts") ---
const AG = (my, slots = null, min = 120) => ({ agenda: { my_next: my, slots, change_min_minutes: min } });
const CX = (result, my = null, extra = {}) => ({ cancel: { result, type_code: 'limpieza', starts_at: S1, ends_at: end(S1, 45),
  my_next: my, change_min_minutes: 120, ...extra } });
const MV = (result, extra = {}) => ({ move: { result, reason: null, type_code: 'limpieza', old_starts_at: S1, old_ends_at: end(S1, 45),
  starts_at: null, ends_at: null, next_slots: null, my_next: null, change_min_minutes: 120, ...extra } });
const MY_VIEW = (my, fecha) => ({ text: fill(T.MY_APPOINTMENT, { tipo: 'una limpieza', ...fecha }), rows: CHANGE_ROWS(my.starts_at) });
const NO_APPT_ROWS = [[btn(LABELS.pedir, 'bk:menu')], RECEPCION];
const KEEP_ROW = [btn(LABELS.mantener, 'bk:v')];
const MOVE_ROWS = (start, slots) => [
  ...slots.map((s) => [btn(s.label, `bk:xs:${code(start)}:${code(s.iso)}`)]),
  [btn(LABELS.mas, `bk:xm:${code(start)}:${code(slots[slots.length - 1].iso)}`)],
  KEEP_ROW,
  RECEPCION,
];
const L2 = { iso: S2, label: 'lun 7 dic · 16:00' };
const L3 = { iso: S3, label: 'mar 8 dic · 9:00' };
const L4 = { iso: S4, label: 'mié 9 dic · 9:00' };
const TOO_LATE_VIEW = C(fill(T.TOO_LATE, { plazo: '2 horas' }), [RECEPCION]);
const CANCEL_CONFIRM_VIEW = C(fill(T.CANCEL_CONFIRM, { tipo: 'una limpieza', ...FECHA }),
  [[btn(LABELS.siAnular, `bk:ac:${code(S1)}`)], [btn(LABELS.mantener, `bk:v:${code(S1)}`)]]);
const NOT_ACTIVE_NONE = C(`${T.NOT_ACTIVE}\n\n${T.NO_APPOINTMENT}`, NO_APPT_ROWS);
const NOT_ACTIVE_MY3 = C(`${T.NOT_ACTIVE}\n\n${MY_VIEW(MY3, FECHA3).text}`, CHANGE_ROWS(S3));
const NC = { consent: false };
const CHANGE_COMPOSE_CASES = [
  // The «Mi cita» view (MC1, MC5)
  ['view, with an appointment', PC('view', 'agenda'), AG(MY), C(MY_VIEW(MY, FECHA).text, CHANGE_ROWS(S1))],
  ['view, none', PC('view', 'agenda'), AG(null), C(T.NO_APPOINTMENT, NO_APPT_ROWS)],
  // Cancel (MC6–MC9, MC17, MC18)
  ['«Anular» → confirmation', PC('cancel_confirm', 'agenda', { start: S1 }), AG(MY), CANCEL_CONFIRM_VIEW],
  ['«Anular», less than 2 h before → too late', PC('cancel_confirm', 'agenda', { start: SOON }), AG(MY_SOON), TOO_LATE_VIEW],
  ['«Anular», appointment gone → not active + none', PC('cancel_confirm', 'agenda', { start: S1 }), AG(null), NOT_ACTIVE_NONE],
  ['«Anular», appointment moved → not active + the new one', PC('cancel_confirm', 'agenda', { start: S1 }), AG(MY3), NOT_ACTIVE_MY3],
  ['«Sí, anular» → cancelled', PC('cancel', 'cancel', { start: S1 }), CX('cancelled'),
    C(fill(T.CANCELLED, { tipo: 'una limpieza', ...FECHA }), NO_APPT_ROWS)],
  ['«Sí, anular» → too late', PC('cancel', 'cancel', { start: SOON }), CX('too_late'), TOO_LATE_VIEW],
  ['«Sí, anular» twice → not found + none', PC('cancel', 'cancel', { start: S1 }), CX('not_found', null, { type_code: null, starts_at: null, ends_at: null }), NOT_ACTIVE_NONE],
  ['«Sí, anular» after a move → not found + the new one', PC('cancel', 'cancel', { start: S1 }), CX('not_found', MY3, { type_code: null, starts_at: null, ends_at: null }), NOT_ACTIVE_MY3],
  ['«Mantener mi cita» → kept + the view', PC('keep', 'agenda', { start: S1 }), AG(MY), C(`${T.KEPT}\n\n${MY_VIEW(MY, FECHA).text}`, CHANGE_ROWS(S1))],
  // Without consent (MC10; spec "Without consent"): only that appointment, and the reception button
  ['no consent: «Anular» → confirmation', PC('cancel_confirm', 'agenda', { start: S1, ...NC }), AG(MY), CANCEL_CONFIRM_VIEW],
  ['no consent: «Anular», gone → not active only', PC('cancel_confirm', 'agenda', { start: S1, ...NC }), AG(MY3), C(T.NOT_ACTIVE, [RECEPCION])],
  ['no consent: «Sí, anular» → cancelled, no «Pedir cita»', PC('cancel', 'cancel', { start: S1, ...NC }), CX('cancelled'),
    C(fill(T.CANCELLED_NO_CONSENT, { tipo: 'una limpieza', ...FECHA }), [RECEPCION])],
  ['no consent: «Sí, anular» → too late', PC('cancel', 'cancel', { start: SOON, ...NC }), CX('too_late'), TOO_LATE_VIEW],
  ['no consent: «Sí, anular» twice → not active only', PC('cancel', 'cancel', { start: S1, ...NC }), CX('not_found', MY3), C(T.NOT_ACTIVE, [RECEPCION])],
  ['no consent: «Mantener mi cita» → kept only', PC('keep', 'none', { start: S1, ...NC }), {}, C(T.KEPT, [RECEPCION])],
  // Move (MC13–MC16)
  ['«Cambiar» → 3 other slots, 6 rows (the current one filtered out)', PC('move_slots', 'agenda', { start: S1 }),
    AG(MY, [slot(S1), slot(S2), slot(S3), slot(S4)]),
    C(fill(T.MOVE_SLOTS, { tipo: 'una limpieza', ...FECHA }), MOVE_ROWS(S1, [L2, L3, L4]))],
  ['«Cambiar» → 1 other slot', PC('move_slots', 'agenda', { start: S1 }), AG(MY, [slot(S1), slot(S3)]),
    C(fill(T.MOVE_SLOTS, { tipo: 'una limpieza', ...FECHA }), MOVE_ROWS(S1, [L3]))],
  ['«Cambiar», no other slot → no slots', PC('move_slots', 'agenda', { start: S1 }), AG(MY, [slot(S1)]),
    C(fill(T.MOVE_NO_SLOTS, { tipo: 'una limpieza' }), [RECEPCION])],
  ['«Cambiar», less than 2 h before → too late', PC('move_slots', 'agenda', { start: SOON }), AG(MY_SOON, [slot(S2)]), TOO_LATE_VIEW],
  ['«Cambiar», appointment gone → not active', PC('move_slots', 'agenda', { start: S1 }), AG(null, []), NOT_ACTIVE_NONE],
  ['«Ver más» while moving', PC('move_more', 'agenda', { start: S1 }), AG(MY, [slot(S3), slot(S4)]),
    C(T.MOVE_MORE_SLOTS, MOVE_ROWS(S1, [L3, L4]))],
  ['«Ver más» while moving, nothing left', PC('move_more', 'agenda', { start: S1 }), AG(MY, []),
    C(fill(T.MOVE_NO_SLOTS, { tipo: 'una limpieza' }), [RECEPCION])],
  ['a slot while moving → confirmation with both dates', PC('move_confirm', 'agenda', { start: S1, target: S3 }), AG(MY),
    C(fill(T.MOVE_CONFIRM, { tipo: 'una limpieza', ...FECHA, fecha_nueva: 'martes 8 de diciembre', hora_nueva: '9:00' }),
      [[btn(LABELS.confirmarCambio, `bk:xc:${code(S1)}:${code(S3)}`)], [btn(LABELS.otroHueco, `bk:x:${code(S1)}`)], KEEP_ROW])],
  ['a slot while moving, too late', PC('move_confirm', 'agenda', { start: SOON, target: S3 }), AG(MY_SOON), TOO_LATE_VIEW],
  ['a slot while moving, already moved', PC('move_confirm', 'agenda', { start: S1, target: S2 }), AG(MY3), NOT_ACTIVE_MY3],
  ['«Confirmar cambio» → moved', PC('move', 'move', { start: S1, target: S3 }), MV('moved', { starts_at: S3, ends_at: end(S3, 45) }),
    C(fill(T.MOVED, { tipo: 'una limpieza', fecha_nueva: 'martes 8 de diciembre', hora_nueva: '9:00' }), CHANGE_ROWS(S3))],
  ['«Confirmar cambio» → taken + the next slots, old kept', PC('move', 'move', { start: S1, target: S3 }),
    MV('taken', { next_slots: [slot(S1), slot(S2)] }), C(fill(T.MOVE_TAKEN, FECHA), MOVE_ROWS(S1, [L2]))],
  ['«Confirmar cambio» → taken, nothing left', PC('move', 'move', { start: S1, target: S3 }), MV('taken', { next_slots: [] }),
    C(fill(T.MOVE_NO_SLOTS, { tipo: 'una limpieza' }), [RECEPCION])],
  ['«Confirmar cambio» → invalid + the next slots', PC('move', 'move', { start: S1, target: S3 }),
    MV('invalid', { reason: 'too_soon', next_slots: [slot(S4)] }), C(fill(T.MOVE_UNAVAILABLE, FECHA), MOVE_ROWS(S1, [L4]))],
  ['«Confirmar cambio» → too late', PC('move', 'move', { start: SOON, target: S3 }), MV('too_late'), TOO_LATE_VIEW],
  ['«Confirmar cambio» twice → not found + the new one', PC('move', 'move', { start: S1, target: S3 }),
    MV('not_found', { type_code: null, old_starts_at: null, old_ends_at: null, my_next: MY3 }), NOT_ACTIVE_MY3],
  // A Neon failure on any change step (MC24)
  ['a Neon failure on the agenda query → D7', PC('cancel_confirm', 'agenda', { start: S1 }), { failed: true }, C(T.ERROR, [RECEPCION])],
  ['a Neon failure on cancel → D7', PC('cancel', 'cancel', { start: S1 }), { failed: true }, C(T.ERROR, [RECEPCION])],
  ['a Neon failure on move → D7', PC('move', 'move', { start: S1, target: S3 }), { failed: true }, C(T.ERROR, [RECEPCION])],
  ['no consent: a Neon failure → D7', PC('cancel', 'cancel', { start: S1, ...NC }), { failed: true }, C(T.ERROR, [RECEPCION])],
];
check('SPEC-008: compose, the change steps', () => {
  const compose = requireFn('compose');
  const wrong = [];
  for (const [name, prep, db, expected] of CHANGE_COMPOSE_CASES) {
    let got;
    try { got = compose(prep, db, NOW); } catch (e) { got = `throws: ${e.message}`; }
    if (JSON.stringify(got) !== JSON.stringify(expected)) wrong.push(`  ${name}\n    expected ${JSON.stringify(expected)}\n    got      ${JSON.stringify(got)}`);
  }
  if (wrong.length) throw new Error(`${wrong.length}/${CHANGE_COMPOSE_CASES.length} cases wrong:\n${wrong.join('\n')}`);
});

check('SPEC-008: every composed change callback fits in 64 bytes', () => {
  const compose = requireFn('compose');
  for (const [name, prep, db] of CHANGE_COMPOSE_CASES) {
    let rows;
    try { rows = compose(prep, db, NOW).rows; } catch (e) { throw new Error(`${name}: ${e.message}`); }
    for (const row of rows) for (const b of row) {
      if (Buffer.byteLength(b.data, 'utf8') > 64) throw new Error(`"${b.data}" too long`);
    }
  }
});

// --- The withdrawal reply (MC11, MC12): «Componer retirada» ---
check('SPEC-008: revokedReply', () => {
  const r = requireFn('revokedReply');
  const REV = 'He retirado tu consentimiento. No procesaré más consultas tuyas. Si cambias de opinión, escribe /privacidad.';
  eq(r(REV, MY, false, NOW), { text: `${REV}\n\n${fill(T.REVOKED_APPOINTMENT, { tipo: 'una limpieza', ...FECHA })}`,
    rows: [[btn(LABELS.anularMiCita, `bk:a:${code(S1)}`)]] }, 'with an appointment → «Anular mi cita»');
  eq(r(REV, null, false, NOW), { text: REV, rows: [] }, 'no appointment → REVOKED_TEXT, no button');
  eq(r(REV, null, true, NOW), { text: `${REV}\n\n${T.REVOKED_LOOKUP_FAILED}`, rows: [] }, 'lookup failed → the human\'s sentence, no button');
  eq(r(REV, MY, true, NOW), { text: `${REV}\n\n${T.REVOKED_LOOKUP_FAILED}`, rows: [] }, 'lookup failed wins');
});

// =====================================================================================================
// SPEC-009: reminders (specs/010-reminders/spec.md RM1–RM6, RM12, RM19, RM20, RM27, RM28)
// =====================================================================================================

const SOON3 = '2026-12-04T09:00:00.000Z'; // vie 4 dic 10:00 Madrid: exactly 3 hours after NOW (opt-in window)
const SOON259 = '2026-12-04T08:59:00.000Z'; // 2 h 59 min after NOW: outside the opt-in window
const FECHA_S3H = { fecha: 'viernes 4 de diciembre', hora: '10:00' };
const VIEW_ROWS = (start, has) => [
  [btn(LABELS.cambiar, `bk:x:${code(start)}`)], [btn(LABELS.anular, `bk:a:${code(start)}`)],
  [has ? btn(LABELS.quitarRecordatorio, `bk:rq:${code(start)}`) : btn(LABELS.recordarme, `bk:ry:${code(start)}`)],
  RECEPCION,
];
const VIEW_TEXT = (has) => `${fill(T.MY_APPOINTMENT, { tipo: 'una limpieza', ...FECHA })}${has ? `\n${T.REMINDER_ON_LINE}` : ''}`;
const AGR = (my, has) => ({ agenda: { my_next: my, slots: null, change_min_minutes: 120, has_reminder: has } });
const RR = (result, my, has) => ({ reminder: { result, my_next: my, has_reminder: has, change_min_minutes: 120 } });

check('SPEC-009: reminder callbacks and the 64-byte limit', () => {
  const c = requireFn('changeCb');
  const far = '2099-12-31T23:45:00.000Z';
  eq(c('reminder_on', S1), `bk:ry:${code(S1)}`, 'Sí, recuérdamela / Recordármela');
  eq(c('reminder_off', S1), `bk:rn:${code(S1)}`, 'No, gracias');
  eq(c('reminder_clear', S1), `bk:rq:${code(S1)}`, 'No quiero recordatorio');
  eq(c('attend', S1), `bk:i:${code(S1)}`, 'Iré');
  for (const k of ['reminder_on', 'reminder_off', 'reminder_clear', 'attend']) {
    const n = Buffer.byteLength(c(k, far), 'utf8');
    if (n > 64) throw new Error(`${k} is ${n} bytes`);
  }
});
check('SPEC-009: parseBookingCallback reads the reminder callbacks', () => {
  const p = requireFn('parseBookingCallback');
  const R = (step) => ({ step, type: null, start: S1, target: null });
  eq(p(`bk:ry:${code(S1)}`), R('reminder_on'), 'bk:ry');
  eq(p(`bk:rn:${code(S1)}`), R('reminder_off'), 'bk:rn');
  eq(p(`bk:rq:${code(S1)}`), R('reminder_clear'), 'bk:rq');
  eq(p(`bk:i:${code(S1)}`), R('attend'), 'bk:i');
  eq(p('bk:r:revision'), { step: 'retry', type: 'revision', start: null }, 'SPEC-007 «Elegir otro hueco» unchanged');
  const bad = { step: 'malformed', type: null, start: null };
  for (const d of ['bk:ry', 'bk:i', `bk:rn:${code(S1)}:${code(S3)}`, 'bk:rq:@@', 'bk:rz:abc', `bk:i:limpieza:${code(S1)}`]) eq(p(d), bad, `malformed ${d}`);
});

const REM_PREPARE_CASES = [
  ['«Sí, recuérdamela»', bk(`bk:ry:${code(S1)}`), PC('reminder_on', 'reminder', { start: S1 })],
  ['«No, gracias» → no write, the view', bk(`bk:rn:${code(S1)}`), PC('reminder_off', 'agenda', { start: S1, from: NOW })],
  ['«No quiero recordatorio»', bk(`bk:rq:${code(S1)}`), PC('reminder_clear', 'reminder', { start: S1 })],
  ['«Iré»', bk(`bk:i:${code(S1)}`), PC('attend', 'reminder', { start: S1 })],
];
check('SPEC-009: prepare, the reminder steps', () => {
  const prepare = requireFn('prepare');
  const wrong = [];
  for (const [name, route, expected] of REM_PREPARE_CASES) {
    let got;
    try { got = prepare(route, null, NOW, true); } catch (e) { got = `throws: ${e.message}`; }
    if (JSON.stringify(got) !== JSON.stringify(expected)) wrong.push(`  ${name}\n    expected ${JSON.stringify(expected)}\n    got      ${JSON.stringify(got)}`);
  }
  if (wrong.length) throw new Error(`${wrong.length}/${REM_PREPARE_CASES.length} cases wrong:\n${wrong.join('\n')}`);
});
check('SPEC-009: every reminder step needs consent (RM6)', () => {
  const prepare = requireFn('prepare');
  const leaked = [];
  for (const d of [`bk:ry:${code(S1)}`, `bk:rn:${code(S1)}`, `bk:rq:${code(S1)}`, `bk:i:${code(S1)}`]) {
    let threw = false;
    try { prepare(bk(d), null, NOW, false); } catch (e) { threw = true; }
    if (!threw) leaked.push(d);
  }
  if (leaked.length) throw new Error(`allowed without consent: ${leaked.join(', ')}`);
});

const OFFER_ROWS = (start) => [[btn(LABELS.siRecuerda, `bk:ry:${code(start)}`)], [btn(LABELS.noGracias, `bk:rn:${code(start)}`)], ...CHANGE_ROWS(start)];
const REM_COMPOSE_CASES = [
  // RM1: the offer after booking, only with at least 3 hours left
  ['booked exactly 3 h ahead → the offer', P('book', 'book', { type: 'limpieza', start: SOON3 }),
    { book: { result: 'booked', reason: null, starts_at: SOON3, ends_at: end(SOON3, 45), next_slots: null, my_next: null } },
    C(`${fill(T.BOOKED, { tipo: 'una limpieza', ...FECHA_S3H })}\n\n${T.REMINDER_OFFER}`, OFFER_ROWS(SOON3))],
  ['booked 2 h 59 min ahead → no offer', P('book', 'book', { type: 'limpieza', start: SOON259 }),
    { book: { result: 'booked', reason: null, starts_at: SOON259, ends_at: end(SOON259, 45), next_slots: null, my_next: null } },
    C(fill(T.BOOKED, { tipo: 'una limpieza', fecha: 'viernes 4 de diciembre', hora: '9:59' }), CHANGE_ROWS(SOON259))],
  // RM5: the view, with and without a reminder; no line when the query does not say
  ['view with a reminder', PC('view', 'agenda'), AGR(MY, true), C(VIEW_TEXT(true), VIEW_ROWS(S1, true))],
  ['view without a reminder', PC('view', 'agenda'), AGR(MY, false), C(VIEW_TEXT(false), VIEW_ROWS(S1, false))],
  ['/micita with a reminder', P('micita', 'agenda'), AGR(MY, true), C(VIEW_TEXT(true), VIEW_ROWS(S1, true))],
  ['view, under 3 h → no reminder line or button', PC('view', 'agenda'), AGR(MY_S3H_LATE(), true),
    C(fill(T.MY_APPOINTMENT, { tipo: 'una limpieza', fecha: 'viernes 4 de diciembre', hora: '9:59' }), CHANGE_ROWS(SOON259))],
  // RM2–RM4
  ['«Sí» → set + the view', PC('reminder_on', 'reminder', { start: S1 }), RR('set', MY, true),
    C(`${T.REMINDER_SET}\n\n${VIEW_TEXT(true)}`, VIEW_ROWS(S1, true))],
  ['«Sí» under 3 h → the view, no reminder button', PC('reminder_on', 'reminder', { start: SOON259 }), RR('too_late', MY_S3H_LATE(), false),
    C(fill(T.MY_APPOINTMENT, { tipo: 'una limpieza', fecha: 'viernes 4 de diciembre', hora: '9:59' }), CHANGE_ROWS(SOON259))],
  ['«Sí» on an appointment that is gone → not active', PC('reminder_on', 'reminder', { start: S1 }), RR('not_found', MY3, false),
    C(`${T.NOT_ACTIVE}\n\n${fill(T.MY_APPOINTMENT, { tipo: 'una limpieza', ...FECHA3 })}`, VIEW_ROWS(S3, false))],
  ['«No, gracias» → off + the view', PC('reminder_off', 'agenda', { start: S1 }), AGR(MY, false),
    C(`${T.REMINDER_OFF}\n\n${VIEW_TEXT(false)}`, VIEW_ROWS(S1, false))],
  ['«No quiero recordatorio» → cleared + the view', PC('reminder_clear', 'reminder', { start: S1 }), RR('cleared', MY, false),
    C(`${T.REMINDER_OFF}\n\n${VIEW_TEXT(false)}`, VIEW_ROWS(S1, false))],
  ['«No quiero recordatorio», gone → not active', PC('reminder_clear', 'reminder', { start: S1 }), RR('not_found', null, false),
    C(`${T.NOT_ACTIVE}\n\n${T.NO_APPOINTMENT}`, [[btn(LABELS.pedir, 'bk:menu')], RECEPCION])],
  // RM19: «Iré»
  ['«Iré» → thanks', PC('attend', 'reminder', { start: S1 }), RR('confirmed', MY, true), C(T.ATTENDANCE, CHANGE_ROWS(S1))],
  ['«Iré» twice → the same reply', PC('attend', 'reminder', { start: S1 }), RR('already', MY, true), C(T.ATTENDANCE, CHANGE_ROWS(S1))],
  ['«Iré» on an appointment that is gone → not active', PC('attend', 'reminder', { start: S1 }), RR('not_found', null, false),
    C(`${T.NOT_ACTIVE}\n\n${T.NO_APPOINTMENT}`, [[btn(LABELS.pedir, 'bk:menu')], RECEPCION])],
  ['a Neon failure on a reminder step → D7', PC('reminder_on', 'reminder', { start: S1 }), { failed: true }, C(T.ERROR, [RECEPCION])],
];
function MY_S3H_LATE() { return { type_code: 'limpieza', starts_at: SOON259, ends_at: end(SOON259, 45) }; }
check('SPEC-009: compose, the reminder steps', () => {
  const compose = requireFn('compose');
  const wrong = [];
  for (const [name, prep, db, expected] of REM_COMPOSE_CASES) {
    let got;
    try { got = compose(prep, db, NOW); } catch (e) { got = `throws: ${e.message}`; }
    if (JSON.stringify(got) !== JSON.stringify(expected)) wrong.push(`  ${name}\n    expected ${JSON.stringify(expected)}\n    got      ${JSON.stringify(got)}`);
  }
  if (wrong.length) throw new Error(`${wrong.length}/${REM_COMPOSE_CASES.length} cases wrong:\n${wrong.join('\n')}`);
});
check('SPEC-009: revokedReply mentions the deleted reminder (RM12)', () => {
  const r = requireFn('revokedReply');
  const REV = 'He retirado tu consentimiento. No procesaré más consultas tuyas. Si cambias de opinión, escribe /privacidad.';
  eq(r(REV, MY, false, NOW, true), {
    text: `${REV}\n\n${fill(T.REVOKED_APPOINTMENT, { tipo: 'una limpieza', ...FECHA })}\n\n${T.REMINDER_WITHDRAWN}`,
    rows: [[btn(LABELS.anularMiCita, `bk:a:${code(S1)}`)]] }, 'with an appointment and a reminder');
  eq(r(REV, MY, false, NOW, false).text, `${REV}\n\n${fill(T.REVOKED_APPOINTMENT, { tipo: 'una limpieza', ...FECHA })}`, 'no reminder');
  eq(r(REV, null, true, NOW, true), { text: `${REV}\n\n${T.REVOKED_LOOKUP_FAILED}`, rows: [] }, 'lookup failed: nothing about the reminder');
});

// === Keyboard shape for A's fixed send nodes (R6 fix; SPEC-008 MC29 adds a sixth) ===
// === SPEC-012: patient contact at booking (specs/013-patient-contact, PC1–PC16) ===

const BOOKABLE_T = ['revision', 'limpieza', 'primera_visita'];
check('SPEC-012: CONTACT_TEXT_VERSION is its own, and SPEC-006 is untouched', () => {
  eq(M.CONTACT_TEXT_VERSION, '1', 'CONTACT_TEXT_VERSION');
});
check('SPEC-012: contact callbacks carry type and slot, fit in 64 bytes, and parse back', () => {
  const make = requireFn('cb');
  const parse = requireFn('parseBookingCallback');
  const far = '2099-12-31T23:45:00.000Z';
  for (const [kind, p, step] of [['contact_yes', 'cy', 'contact_yes'], ['contact_no', 'cn', 'contact_no'], ['confirm_contact', 'cc', 'confirm_contact']]) {
    eq(make(kind, 'limpieza', S1), `bk:${p}:limpieza:${code(S1)}`, kind);
    for (const t of BOOKABLE_T) {
      const d = make(kind, t, far);
      if (Buffer.byteLength(d) > 64) throw new Error(`${d} is too long`);
    }
    eq(parse(`bk:${p}:limpieza:${code(S1)}`), { step, type: 'limpieza', start: S1 }, `parse ${p}`);
    eq(parse(`bk:${p}:blanqueamiento:${code(S1)}`).step, 'malformed', `${p} with a request-only type`);
    eq(parse(`bk:${p}:limpieza`).step, 'malformed', `${p} without a slot`);
  }
});

check('SPEC-012: validName (D8: not empty, at most 60 characters)', () => {
  const f = requireFn('validName');
  eq(f('  Juan García  '), 'Juan García', 'trimmed');
  eq(f('Dolores Fuertes de Barriga'), 'Dolores Fuertes de Barriga', 'a name that looks like a symptom');
  eq(f(''), null, 'empty');
  eq(f('   '), null, 'only spaces');
  eq(f('a'.repeat(60)), 'a'.repeat(60), '60 characters');
  eq(f('a'.repeat(61)), null, '61 characters');
  eq(f(null), null, 'no text');
});
check('SPEC-012: cleanPhone and validPhone (D8, O3: clean, + only first, 9–15)', () => {
  const c = requireFn('cleanPhone');
  const f = requireFn('validPhone');
  eq(c(' 612 345 678 '), '612345678', 'spaces');
  eq(c('+34 612-345-678'), '+34612345678', 'dashes');
  eq(c('(612) 345.678'), '612345678', 'brackets and dots');
  eq(f('612 345 678'), '612345678', 'with spaces');
  eq(f('+34 612 34 56 78'), '+34612345678', 'international');
  eq(f('612345678'), '612345678', '9 digits');
  eq(f('+12345678901234'), '+12345678901234', '15 characters');
  eq(f('+123456789012345'), null, '16 characters');
  eq(f('61234567'), null, '8 digits');
  eq(f('612a45678'), null, 'a letter');
  eq(f('6+12345678'), null, '+ not first');
  eq(f('++612345678'), null, 'two +');
  eq(f(''), null, 'empty');
  eq(f('[TELEFONO]'), null, 'a placeholder');
});
check('SPEC-012: contactInput (PC7–PC9: store, retry twice, give up at the third)', () => {
  const f = requireFn('contactInput');
  eq(f({ step: 'name', attempts: 0 }, '  Juan García '), { action: 'store', field: 'name', value: 'Juan García', attempts: 0 }, 'a good name');
  eq(f({ step: 'phone', attempts: 0 }, '612 345 678'), { action: 'store', field: 'phone', value: '612345678', attempts: 0 }, 'a good phone');
  eq(f({ step: 'name', attempts: 0 }, ''), { action: 'retry', field: 'name', value: null, attempts: 1 }, 'first bad name');
  eq(f({ step: 'name', attempts: 1 }, 'a'.repeat(61)), { action: 'retry', field: 'name', value: null, attempts: 2 }, 'second bad name');
  eq(f({ step: 'name', attempts: 2 }, ''), { action: 'give_up', field: 'name', value: null, attempts: 3 }, 'third bad name');
  eq(f({ step: 'phone', attempts: 2 }, '123'), { action: 'give_up', field: 'phone', value: null, attempts: 3 }, 'third bad phone');
  eq(f({ step: 'phone', attempts: 1 }, '+34 612 345 678'), { action: 'store', field: 'phone', value: '+34612345678', attempts: 1 }, 'good after one failure');
});

const CONTACT = (field, value, attempts) => ({ field, value, attempts });
const ctext = (text, pending) => ({ kind: 'contact_text', text, contact: pending, type: 'limpieza', start: S1 });
const CONTACT_PREPARE_CASES = [
  // W5 fix 1 (human, 2026-12-01): «No, sin datos» also closes a step left open in the middle (contact_drop).
  ['«No, sin datos» → the anonymous confirmation, and the step is closed (PC2)', bk(`bk:cn:limpieza:${code(S1)}`), null, P('confirm', 'contact_drop', { type: 'limpieza', start: S1 })],
  ['«Sí, darlos» → open the step (PC3)', bk(`bk:cy:limpieza:${code(S1)}`), null, P('contact_start', 'contact_start', { type: 'limpieza', start: S1 })],
  ['«Confirmar» with contact → book with contact (PC11)', bk(`bk:cc:limpieza:${code(S1)}`), null, P('book_contact', 'book_contact', { type: 'limpieza', start: S1 })],
  ['a good name → store it', ctext('Juan García', { step: 'name', attempts: 0 }), null,
    P('contact_store', 'contact_step', { type: 'limpieza', start: S1, contact: CONTACT('name', 'Juan García', 0) })],
  ['a good phone → store it', ctext('612-345-678', { step: 'phone', attempts: 0 }), null,
    P('contact_store', 'contact_step', { type: 'limpieza', start: S1, contact: CONTACT('phone', '612345678', 0) })],
  ['a bad phone → count the attempt', ctext('12', { step: 'phone', attempts: 0 }), null,
    P('contact_retry', 'contact_step', { type: 'limpieza', start: S1, contact: CONTACT('phone', null, 1) })],
  ['a third bad name → drop the step', ctext('', { step: 'name', attempts: 2 }), null,
    P('contact_give_up', 'contact_drop', { type: 'limpieza', start: S1, contact: CONTACT('name', null, 3) })],
];
check('SPEC-012: prepare, the contact steps', () => {
  const prepare = requireFn('prepare');
  const wrong = [];
  for (const [name, route, phrase, expected] of CONTACT_PREPARE_CASES) {
    let got;
    try { got = prepare(route, phrase, NOW); } catch (e) { got = `throws: ${e.message}`; }
    if (JSON.stringify(got) !== JSON.stringify(expected)) wrong.push(`  ${name}\n    expected ${JSON.stringify(expected)}\n    got      ${JSON.stringify(got)}`);
  }
  if (wrong.length) throw new Error(`${wrong.length}/${CONTACT_PREPARE_CASES.length} cases wrong:\n${wrong.join('\n')}`);
});
check('SPEC-012: every contact step needs consent in force (PC5)', () => {
  const prepare = requireFn('prepare');
  for (const [name, route] of CONTACT_PREPARE_CASES) {
    let threw = false;
    try { prepare(route, null, NOW, false); } catch (e) { threw = true; }
    if (!threw) throw new Error(`${name}: did not refuse without consent`);
  }
});

const SIN_DATOS = [btn(LABELS.sinDatos, `bk:cn:limpieza:${code(S1)}`)];
const CONFIRM_ANON = fill(T.CONFIRM, { tipo: 'una limpieza', ...FECHA });
const CONTACT_COMPOSE_CASES = [
  ['slot → the offer (PC1)', P('contact_offer', 'none', { type: 'limpieza', start: S1 }), {},
    C(T.CONTACT_OFFER, [[btn(LABELS.darDatos, `bk:cy:limpieza:${code(S1)}`)], SIN_DATOS, [btn(LABELS.otroHueco, 'bk:r:limpieza')]])],
  ['step opened → ask the name (PC3)', P('contact_start', 'contact_start', { type: 'limpieza', start: S1 }), { contact: { result: 'started' } },
    C(T.ASK_NAME, [SIN_DATOS])],
  ['name stored → ask the phone (PC8)', P('contact_store', 'contact_step', { type: 'limpieza', start: S1, contact: CONTACT('name', 'Juan García', 0) }),
    { contact: { result: 'stored' } }, C(T.ASK_PHONE, [SIN_DATOS])],
  ['phone stored → confirmation with the contact line (PC8)', P('contact_store', 'contact_step', { type: 'limpieza', start: S1, contact: CONTACT('phone', '612345678', 0) }),
    { contact: { result: 'ready', name: 'Juan García', phone: '612345678' } },
    C(`${CONFIRM_ANON}\n\n${fill(T.CONTACT_LINE, { nombre: 'Juan García', telefono: '612345678' })}`,
      [[btn(LABELS.confirmar, `bk:cc:limpieza:${code(S1)}`)], [btn(LABELS.otroHueco, 'bk:r:limpieza')]])],
  ['bad name → retry (PC9)', P('contact_retry', 'contact_step', { type: 'limpieza', start: S1, contact: CONTACT('name', null, 1) }),
    { contact: { result: 'retry' } }, C(T.RETRY_NAME, [SIN_DATOS])],
  ['bad phone → retry (PC9)', P('contact_retry', 'contact_step', { type: 'limpieza', start: S1, contact: CONTACT('phone', null, 2) }),
    { contact: { result: 'retry' } }, C(T.RETRY_PHONE, [SIN_DATOS])],
  ['«No, sin datos» after closing the step → the anonymous confirmation (PC2)', P('confirm', 'contact_drop', { type: 'limpieza', start: S1 }), { contact: { result: 'dropped' } },
    C(CONFIRM_ANON, [[btn(LABELS.confirmar, `bk:c:limpieza:${code(S1)}`)], [btn(LABELS.otroHueco, 'bk:r:limpieza')]])],
  ['third failure → the anonymous confirmation (PC9)', P('contact_give_up', 'contact_drop', { type: 'limpieza', start: S1, contact: CONTACT('phone', null, 3) }),
    { contact: { result: 'dropped' } },
    C(`${T.CONTACT_GAVE_UP}\n\n${CONFIRM_ANON}`, [[btn(LABELS.confirmar, `bk:c:limpieza:${code(S1)}`)], [btn(LABELS.otroHueco, 'bk:r:limpieza')]])],
  ['booked with contact → as booked (PC11)', P('book_contact', 'book_contact', { type: 'limpieza', start: S1 }),
    { book: { result: 'booked', reason: null, starts_at: S1, ends_at: end(S1, 45), next_slots: null, my_next: null } },
    C(`${fill(T.BOOKED, { tipo: 'una limpieza', ...FECHA })}\n\n${T.REMINDER_OFFER}`,
      [[btn(LABELS.siRecuerda, `bk:ry:${code(S1)}`)], [btn(LABELS.noGracias, `bk:rn:${code(S1)}`)], ...CHANGE_ROWS(S1)])],
  ['booked with contact, slot taken → next slots, no contact kept (PC11)', P('book_contact', 'book_contact', { type: 'limpieza', start: S1 }),
    { book: { result: 'taken', reason: null, next_slots: [slot(S2), slot(S3)], my_next: null } },
    C(T.TAKEN, SLOT_ROWS('limpieza', [THREE[1], THREE[2]]))],
  ['a Neon failure in a contact step → D7', P('contact_store', 'contact_step', { type: 'limpieza', start: S1, contact: CONTACT('name', 'Juan García', 0) }),
    { failed: true }, C(T.ERROR, [RECEPCION])],
];
check('SPEC-012: compose, the contact steps', () => {
  const compose = requireFn('compose');
  const wrong = [];
  for (const [name, prep, db, expected] of CONTACT_COMPOSE_CASES) {
    let got;
    try { got = compose(prep, db, NOW); } catch (e) { got = `throws: ${e.message}`; }
    if (JSON.stringify(got) !== JSON.stringify(expected)) wrong.push(`  ${name}\n    expected ${JSON.stringify(expected)}\n    got      ${JSON.stringify(got)}`);
  }
  if (wrong.length) throw new Error(`${wrong.length}/${CONTACT_COMPOSE_CASES.length} cases wrong:\n${wrong.join('\n')}`);
});
check('SPEC-012: the group texts (PC12, PC14, PC15: C- code; no name or phone on move or cancel)', () => {
  eq(requireFn('groupContactText')({ code: 'C-7KQ3', start: S1, name: 'Juan García', phone: '612345678' }),
    '[C-7KQ3] Cita 07/12 09:00 · Juan García · 612345678', 'contact');
  eq(requireFn('groupMovedText')('C-7KQ3', S3), '[C-7KQ3] Cita movida al 08/12 a las 09:00.', 'moved');
  eq(requireFn('groupCancelledText')('C-7KQ3'), '[C-7KQ3] Cita anulada.', 'cancelled');
});
check('SPEC-012: the patient never reads a C- code, and the offer explains the deletion', () => {
  for (const [name, prep, db] of CONTACT_COMPOSE_CASES) {
    const out = requireFn('compose')(prep, db, NOW);
    if (/\bC-[A-Z2-9]{4}\b/.test(out.text)) throw new Error(`${name} shows a C- code`);
  }
  if (!/cifrados 7 días/.test(T.CONTACT_OFFER) || !/\/privacidad/.test(T.CONTACT_OFFER)) throw new Error('offer text');
});

// n8n drops a whole-keyboard expression (fixedCollection), so A sends with «Responder reserva (1)»…«(6)»:
// every booking keyboard must have 1 to 6 rows of exactly one button each.
check('every composed keyboard has 1–6 rows of exactly one button', () => {
  const compose = requireFn('compose');
  const k = requireFn('toTelegramKeyboard');
  const wrong = [];
  for (const [name, prep, db] of [...COMPOSE_CASES, ...CHANGE_COMPOSE_CASES, ...REM_COMPOSE_CASES, ...CONTACT_COMPOSE_CASES]) {
    let rows;
    try { rows = compose(prep, db, NOW).rows; } catch (e) { wrong.push(`${name}: ${e.message}`); continue; }
    if (rows.length < 1 || rows.length > 6) wrong.push(`${name}: ${rows.length} rows`);
    rows.forEach((row, i) => { if (row.length !== 1) wrong.push(`${name}: row ${i} has ${row.length} buttons`); });
    if (k(rows).rows.length !== rows.length) wrong.push(`${name}: toTelegramKeyboard changed the row count`);
  }
  if (wrong.length) throw new Error(wrong.join('; '));
});

// === The Telegram keyboard parameter (plan Step 5: one expression for the whole keyboard) ===

check('toTelegramKeyboard', () => {
  const k = requireFn('toTelegramKeyboard');
  eq(k([[btn('A', 'bk:menu')], [btn('B', 'handoff'), btn('C', 'bk:o')]]), { rows: [
    { row: { buttons: [{ text: 'A', additionalFields: { callback_data: 'bk:menu' } }] } },
    { row: { buttons: [{ text: 'B', additionalFields: { callback_data: 'handoff' } }, { text: 'C', additionalFields: { callback_data: 'bk:o' } }] } },
  ] }, 'rows');
  eq(k([]), { rows: [] }, 'empty');
});

// === Sync with the exported workflow A (BK23) ===

check('n8n nodes of A carry this exact code', () => {
  if (!fs.existsSync(EXPORT_PATH)) { console.log('SKIP sync check: no export of A'); return; }
  const nodes = (JSON.parse(fs.readFileSync(EXPORT_PATH, 'utf8'))[0] || {}).nodes || [];
  // SPEC-009: citas.js gained the reminder steps in N1, and A's export gets them in N4. Until A has
  // «Recordatorio», its booking nodes still carry the SPEC-008 module, so the check waits.
  if (!nodes.some((n) => n.name === 'Recordatorio')) {
    console.log("SKIP sync check: A's export has no SPEC-009 nodes yet; citas.js is checked against it from SPEC-009 N4 (hasta N4)");
    return;
  }
  for (const name of NODE_NAMES) {
    const node = nodes.find((n) => n.name === name);
    if (!node) { console.log(`SKIP sync check: node "${name}" not in A's export yet`); continue; }
    if (!node.parameters.jsCode.startsWith(source)) throw new Error(`"${name}" jsCode does not start with citas.js`);
    console.log(`sync check run: "${name}" in lifecenter-telegram-demo.json`);
  }
});

// --- Report ---
console.log(`\n== SPEC-007 booking report\nphrases: ${positives.length} positives, ${negatives.length} negatives`);
if (phraseReport) {
  console.log(`  positives matched: ${positives.length - phraseReport.fn.length}/${positives.length}`);
  console.log(`  negatives matched (must be 0): ${phraseReport.fp.length}`);
  console.log(`  wrong type: ${phraseReport.wrongType.length}`);
}
console.log(`prepare cases: ${PREPARE_CASES.length} | compose cases: ${COMPOSE_CASES.length}`);
console.log(`\n== SPEC-008 move and cancel report\nchange phrases: ${changePositives.length} positives, ${changeNegatives.length} negatives`);
if (changeReport) {
  console.log(`  positives matched: ${changePositives.length - changeReport.fn.length}/${changePositives.length}`);
  console.log(`  negatives matched (must be 0): ${changeReport.fp.length}`);
}
if (crossReport) {
  console.log(`  booking detector on change positives (must be 0): ${crossReport.bookingOnChange.length}`);
  console.log(`  change detector on booking positives (must be 0): ${crossReport.changeOnBooking.length}`);
}
console.log(`prepare cases: ${CHANGE_PREPARE_CASES.length} | compose cases: ${CHANGE_COMPOSE_CASES.length}`);
console.log(failures ? `\nRED: ${failures} check(s) failed` : '\nGREEN: all checks passed');
process.exit(failures ? 1 : 0);
