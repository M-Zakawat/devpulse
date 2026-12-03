/**
 * ui.js — colors, banner, table, spinner (zero dependency, sirf ANSI codes)
 *
 * Windows Terminal / VSCode terminal / PowerShell 7 = full colors.
 * Agar purane console me codes text ki tarah dikhen to --plain flag ya
 * NO_COLOR=1 environment variable use karo.
 */
const PLAIN = process.argv.includes('--plain') || !!process.env.NO_COLOR || !process.stdout.isTTY;

const paint = (code, s) => (PLAIN ? String(s) : `\x1b[${code}m${String(s)}\x1b[0m`);

function banner() {
    const W = 46;
    const row = (inner, fn) => paint(36, '  │') + fn(inner.padEnd(W)) + paint(36, '│');
    console.log('');
    console.log(paint(36, '  ┌' + '─'.repeat(W) + '┐'));
    console.log(row('  D e v P u l s e   C L I   ·   v1.0', (s) => paint(1, s)));
    console.log(row('  webhook mocking + chaos, terminal se', (s) => paint(90, s)));
    console.log(paint(36, '  └' + '─'.repeat(W) + '┘'));
    console.log('');
}

// Table column width ANSI escape codes ignore kar ke count karta hai,
// warna colored cells ki alignment kharab ho jati hai.
function table(headers, rows) {
    const vis = (s) => String(s).replace(/\x1b\[[0-9;]*m/g, '').length;
    const widths = headers.map((h, i) => Math.max(vis(h), ...rows.map((r) => vis(r[i] ?? ''))));
    const sep = (l, m, r) => paint(90, l + widths.map((w) => '─'.repeat(w + 2)).join(m) + r);
    const rowLine = (cells) =>
        ' ' +
        cells
            .map((c, i) => String(c ?? '') + ' '.repeat(Math.max(0, widths[i] - vis(c) + 1)))
            .join(paint(90, '│'));
    if (!PLAIN) console.log(sep('┌', '┬', '┐'));
    console.log(rowLine(headers));
    if (!PLAIN) console.log(sep('├', '┼', '┤'));
    rows.forEach((rw) => console.log(rowLine(rw)));
    if (!PLAIN) console.log(sep('└', '┴', '┘'));
}

function die(msg, tips = []) {
    ui.err(msg);
    (tips || []).filter(Boolean).forEach((t) => console.log(paint(90, '   → ' + t)));
    process.exit(1);
}

function spinner(msg) {
    if (PLAIN || !process.stdout.isTTY) {
        console.log(paint(90, '… ' + msg));
        return () => { };
    }
    const frames = ['|', '/', '-', '\\'];
    let i = 0;
    const timer = setInterval(() => {
        process.stdout.write(`\r${paint(36, frames[i++ % frames.length])} ${msg}  `);
    }, 90);
    return () => {
        clearInterval(timer);
        process.stdout.write('\r\x1b[K');
    };
}

function statusColor(s) {
    const str = String(s);
    const n = parseInt(str, 10);
    if (n >= 200 && n < 300) return paint(32, str);
    if (n >= 500) return paint(31, str);
    if (n >= 400) return paint(33, str);
    return paint(90, str);
}

const ui = {
    plain: PLAIN,
    bold: (s) => paint(1, s),
    dim: (s) => paint(2, s),
    red: (s) => paint(31, s),
    green: (s) => paint(32, s),
    yellow: (s) => paint(33, s),
    blue: (s) => paint(34, s),
    magenta: (s) => paint(35, s),
    cyan: (s) => paint(36, s),
    gray: (s) => paint(90, s),
    banner,
    ok: (m) => console.log(paint(32, '✔ ') + m),
    warn: (m) => console.log(paint(33, '! ') + m),
    err: (m) => console.log(paint(31, '✖ ') + m),
    info: (m) => console.log(paint(36, '» ') + m),
    hr: () => console.log(paint(90, '  ' + '─'.repeat(52))),
    table,
    kv: (k, v, fn) =>
        console.log('  ' + paint(90, String(k).padEnd(10)) + (fn ? fn(String(v)) : String(v))),
    die,
    spinner,
    statusColor,
};

module.exports = ui;