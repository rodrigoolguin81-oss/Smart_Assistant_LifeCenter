// SPEC-001 R20 tests for n8n/code/cita_visible.js: what the patient reads of a validated answer.
// Run: node n8n/code/cita_visible.test.js   — no dependencies; exits non-zero on any failure.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const SOURCE_PATH = path.join(__dirname, 'cita_visible.js');
const EXPORT_PATH = path.join(ROOT, 'n8n', 'workflows', 'lifecenter-demo-core.json');
const NODE_NAME = 'Validar y componer';

const source = fs.existsSync(SOURCE_PATH) ? fs.readFileSync(SOURCE_PATH, 'utf8').replace(/\r\n/g, '\n') : '';
const M = new Function(source + '\nreturn { visibleText: typeof visibleText === "undefined" ? undefined : visibleText };')();

let failures = 0;
function check(name, fn) {
  try { fn(); } catch (e) { failures++; console.log(`FAIL ${name}: ${e.message}`); }
}
function eq(actual, expected, what) {
  if (actual !== expected) throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
function f(text) {
  if (typeof M.visibleText !== 'function') throw new Error('visibleText is not implemented in cita_visible.js');
  return M.visibleText(text);
}

const TAR = '[TAR-001 | vigente desde 01/01/2026]';
const TRA = '[TRA-001 | vigente desde 15/03/2026]';

check('the source id goes, the validity date stays in parentheses', () => {
  eq(f(`La limpieza dental cuesta 60 € ${TAR}.`), 'La limpieza dental cuesta 60 € (vigente desde 01/01/2026).', 'one citation');
});
check('several citations, each with its date', () => {
  eq(f(`La limpieza cuesta 60 € ${TAR} y elimina el sarro ${TRA}.`),
    'La limpieza cuesta 60 € (vigente desde 01/01/2026) y elimina el sarro (vigente desde 15/03/2026).', 'two citations');
});
check('the same date twice in a row is said once', () => {
  eq(f(`Cuesta 60 € ${TAR} ${TAR.replace('TAR', 'HOR')}.`), 'Cuesta 60 € (vigente desde 01/01/2026).', 'repeated date');
});
check('a reference with no date leaves no empty parentheses', () => {
  eq(f('La limpieza cuesta 60 € [TAR-001].'), 'La limpieza cuesta 60 €.', 'bare id');
  eq(f('La limpieza cuesta 60 € [TAR-001 | sin fecha].'), 'La limpieza cuesta 60 €.', 'id without a date');
});
check('no source id is left for the patient', () => {
  const out = f(`Abre de 9:00 a 14:00 ${TAR.replace('TAR', 'HOR')}. Cuesta 60 € ${TAR}.`);
  if (/[A-Z]{2,}-\d+|\[|\]/.test(out)) throw new Error(`still has an id or a bracket: ${out}`);
});
check('other brackets and a text with no citation do not change', () => {
  eq(f('Sin citas, 60 €.'), 'Sin citas, 60 €.', 'no citation');
  eq(f('Pregunta de [NOMBRE] sobre la limpieza.'), 'Pregunta de [NOMBRE] sobre la limpieza.', 'a placeholder');
});
check('the citation at the end of a paragraph keeps the line breaks', () => {
  eq(f(`Cuesta 60 € ${TAR}\n\nOtra línea.`), 'Cuesta 60 € (vigente desde 01/01/2026)\n\nOtra línea.', 'line breaks');
});

// --- Sync with B's export: «Validar y componer» carries this exact snippet (R20) ---
check(`"${NODE_NAME}" of B carries cita_visible.js`, () => {
  const wf = JSON.parse(fs.readFileSync(EXPORT_PATH, 'utf8'));
  const node = (Array.isArray(wf) ? wf[0] : wf).nodes.find((n) => n.name === NODE_NAME);
  if (!node) throw new Error(`node "${NODE_NAME}" not in B's export`);
  if (!source || !node.parameters.jsCode.includes(source)) throw new Error(`"${NODE_NAME}" does not contain cita_visible.js`);
  console.log(`sync check run: "${NODE_NAME}" in lifecenter-demo-core.json`);
});

console.log(failures ? `\nRED: ${failures} check(s) failed` : '\nGREEN: all checks passed');
process.exit(failures ? 1 : 0);
