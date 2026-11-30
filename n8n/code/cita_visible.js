// --- SPEC-001 R20 (human, 2026-11-30): what the patient reads of a validated answer. Runs AFTER validation:
// «[TAR-001 | vigente desde 01/01/2026]» becomes «(vigente desde 01/01/2026)», and a reference with no date
// goes away with no empty parentheses. The citations returned to A keep the source id; only the text changes.
// Paste-ready: B's «Validar y componer» carries this exact snippet (checked by cita_visible.test.js). ---
function visibleText(text) {
  return String(text)
    .replace(/[ \t]*\[[^\s\[\]|]+ \| (vigente desde \d{2}\/\d{2}\/\d{4})\]/g, ' ($1)')
    .replace(/(\(vigente desde \d{2}\/\d{2}\/\d{4}\))(?:[ \t]*\1)+/g, '$1')
    .replace(/[ \t]*\[[A-Z]{2,}-\d+(?:[^\[\]]*)?\]/g, '')
    .replace(/[ \t]+([.,;:])/g, '$1')
    .trim();
}
