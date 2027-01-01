export function csvCell(value) {
    const cell = String(value ?? '');
    const safe = /^[\s\u0000-\u001f]*[=+@-]/u.test(cell) ? "'" + cell : cell;
    return '"' + safe.replaceAll('"', '""') + '"';
}
