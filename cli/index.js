#!/usr/bin/env node
/**
 * ============================================================
 *  DevPulse CLI v1.2 — Sprint 7 + 8 + 10 + 11
 *  Sprint 7: init/endpoints/create/send/chaos/logs/events/doctor
 *  Sprint 8: replay (signed re-delivery) + rules (response rules)
 *  Sprint 10: dest (destination forwarding — gateway model)
 *  Sprint 11: login/register/whoami/logout (JWT auth — token config me)
 *  FYP: Muhammad Zakawat + Muhammad Usman | Supervisor: Sir Salman
 *  Repo: github.com/M-Zakawat/devpulse
 *
 *  DESIGN NOTES (viva GOLD):
 *  1. Secret CLI/browser me KABHI nahi jaata. Signed delivery hamesha
 *     backend ke /api/send se hoti hai (DB se secret, raw body,
 *     HMAC-SHA256, timing-safe compare). CLI sirf payload bhejta hai.
 *  2. Backend ke kuch route paths CLI ko pehle se pata nahi — probe()
 *     candidates try karke working path cache kar leta hai.
 *  3. CLI direct localhost pe baat karta hai — ngrok sirf EXTERNAL
 *     senders (GitHub/Stripe) ke liye chahiye hota hai.
 * ============================================================
 */
const { program } = require('commander');
const readline = require('readline/promises'); // Sprint 11: interactive login prompt
const ui = require('./lib/ui');
const { load, save, FILE } = require('./lib/config');
const api = require('./lib/api');
const { localPayload, PROVIDERS } = require('./lib/localgen');

const pkg = require('./package.json');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cut = (s, n) => {
    s = String(s ?? '');
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
};
const mask = (s) => {
    s = String(s || '');
    return s ? s.slice(0, 8) + '••••••' : '—';
};

/* ---------------- error handling (friendly, bhai style) ---------------- */

function handleErr(err) {
    if (err && err.friendly) {
        return ui.die(err.friendly, ['poora health check chalao: devpulse doctor']);
    }
    if (err && err.attempts) {
        return ui.die('Route match nahi hua (sab candidates 404):', [
            'backend chal raha hai aur routes mounted hain? (devpulse doctor)',
            'lib/api.js → ROUTES arrays me apna exact path 1 line me add kar do',
            ...err.attempts.slice(0, 5).map((a) => 'try: ' + a),
        ]);
    }
    if (err && err.slug) {
        return ui.die(`Endpoint '${err.slug}' list me nahi mila.`, [
            'devpulse endpoints  — saare slugs dekho',
            'devpulse create <name> — naya endpoint banao',
        ]);
    }
    return ui.die(err && err.message ? err.message : 'Unexpected error', [
        err && err.stack ? err.stack.split('\n')[1] || '' : '',
    ]);
}

function run(fn) {
    return async (...args) => {
        try {
            await fn(...args);
        } catch (err) {
            handleErr(err);
        }
    };
}

/* ---------------- shared helpers ---------------- */

function chaosOn(ep) {
    if (!ep) return false;
    if (typeof ep.chaosEnabled === 'boolean') return ep.chaosEnabled;
    if (ep.chaos && typeof ep.chaos.enabled === 'boolean') return ep.chaos.enabled;
    if (ep.chaos && typeof ep.chaos.on === 'boolean') return ep.chaos.on;
    return false;
}

/* ============================================================ */

program
    .name('devpulse')
    .description('DevPulse CLI — webhook mocking, signed delivery aur chaos engine, terminal se')
    .version(pkg.version)
    .option('--plain', 'colors off (purane consoles ke liye)');

/* ---------------- devpulse init ---------------- */

program
    .command('init')
    .description('Backend se handshake + config save (~/.devpulse-cli.json)')
    .option('-u, --url <url>', 'backend base URL', 'http://localhost:5000')
    .action(
        run(async (opts) => {
            const url = String(opts.url).replace(/\/+$/, '');
            ui.banner();
            const stop = ui.spinner(`handshake with ${url}`);
            let up = false;
            let via = '';
            for (const p of ['/api/payload/events', '/api/health', '/']) {
                try {
                    const r = await api.req(url + p);
                    if (r.status < 500) {
                        up = true;
                        via = p;
                        break;
                    }
                } catch {
                    // agla candidate
                }
            }
            stop();
            if (!up) {
                ui.die(`Backend ${url} pe nahi mila.`, [
                    'backend/ folder me `npm start` (port 5000)',
                    'ya project root ke devpulse-start.bat ko double-click karo',
                    'ngrok chahiye to: ngrok http 5000 --domain=<apna-domain>',
                ]);
            }
            save({ apiBase: url });
            ui.ok(`Connected via ${url}${via} — config saved: ${FILE}`);
            console.log();
            ui.info('Ab ye chala sakta hai bhai:');
            console.log(ui.gray('  devpulse endpoints                        # endpoints ki table'));
            console.log(ui.gray('  devpulse create "Stripe Sandbox"          # naya endpoint'));
            console.log(ui.gray('  devpulse send <slug> -p github -e push    # SIGNED delivery'));
            console.log(ui.gray('  devpulse chaos <slug> --on --delay 300 --status 500'));
            console.log(ui.gray('  devpulse logs <slug> --watch              # live tail'));
            console.log(ui.gray('  devpulse doctor                           # full health check'));
        })
    );

/* ---------------- devpulse endpoints ---------------- */

program
    .command('endpoints')
    .alias('ls')
    .description('Saare webhook endpoints ki table')
    .action(
        run(async () => {
            ui.banner();
            const r = await api.probe('list', { paths: api.ROUTES.list, methods: ['GET'] });
            const arr = Array.isArray(r.data)
                ? r.data
                : (r.data && (r.data.endpoints || r.data.data || r.data.hooks || r.data.webhooks)) || [];
            if (!arr.length) {
                return ui.warn('Koi endpoint nahi mila. Banao: devpulse create "My Service"');
            }
            ui.ok(`${arr.length} endpoint(s) found via ${r.method} ${r.path}`);
            console.log();
            ui.table(
                ['NAME', 'SLUG', 'SECRET', 'CHAOS', 'CREATED'],
                arr.map((e) => [
                    cut(e.name, 18),
                    cut(e.slug || e._id || e.id || '?', 20),
                    mask(e.secret || e.webhookSecret || ''),
                    chaosOn(e) ? ui.red('ON') : ui.gray('off'),
                    cut(String(e.createdAt || e.created_at || '').slice(0, 10), 12),
                ])
            );
            console.log();
            console.log(ui.gray('  Tip: secret poora dekhna ho to app ke endpoint card se copy karo.'));
        })
    );

/* ---------------- devpulse create ---------------- */

program
    .command('create <name>')
    .description('Naya endpoint banao (name se slug + secret milta hai)')
    .option('--dest <url>', 'destination forwarding URL (Sprint 10: delivery aapke server pe)')
    .action(
        run(async (name, opts) => {
            ui.banner();
            const stop = ui.spinner(`creating '${name}'`);
            let r;
            try {
                r = await api.probe('create', {
                    paths: api.ROUTES.create,
                    methods: ['POST'],
                    buildBody: () => ({ name }),
                });
            } finally {
                stop();
            }
            const ep = (r.data && (r.data.endpoint || r.data.data || r.data.hook)) || r.data || {};
            console.log();
            ui.ok(`Endpoint created via ${r.method} ${r.path}`);
            ui.kv('Name', ep.name || name, ui.bold);
            ui.kv('Slug', ep.slug || ep._id || ep.id || '?', ui.cyan);
            ui.kv(
                'Secret',
                ep.secret || ep.webhookSecret || '(backend ne response me nahi bheja — app se dekh lena)',
                ui.yellow
            );
            const slug = ep.slug || ep._id || ep.id || '?';
            console.log();
            console.log('  ' + ui.gray('Webhook URL (local, app ke card pe bhi yehi hota hai):'));
            console.log('  ' + ui.cyan(`${api.base()}/hooks/${slug}`));
            console.log('  ' + ui.gray('GitHub/Stripe ke liye tunnel wala version:'));
            console.log('  ' + ui.cyan(`https://<tunnel-domain>/hooks/${slug}`));

            // Sprint 10: destination forwarding turant set karo
            if (opts.dest) {
                try {
                    const rd = await api.req(`/api/destination/${encodeURIComponent(slug)}`, {
                        method: 'PUT',
                        body: { destinationUrl: opts.dest },
                    });
                    if (rd.status === 200 && rd.data && rd.data.ok !== false) {
                        ui.ok(`Forwarding ON → ${opts.dest}`);
                    } else {
                        ui.warn(`Destination save fail (${rd.status}) — baad me: devpulse dest ${slug} ${opts.dest}`);
                    }
                } catch (e) {
                    ui.warn(`Destination save fail: ${e.message}`);
                }
            }
        })
    );

/* ---------------- devpulse send ---------------- */

program
    .command('send <slug>')
    .description('Payload generate karke SIGNED delivery bhejta hai (backend /api/send se)')
    .option('-p, --provider <name>', 'github | stripe | shopify', 'github')
    .option('-e, --event <name>', 'event name, e.g. push', 'push')
    .option('--json', 'poora payload print karo')
    .action(
        run(async (slug, opts) => {
            ui.banner();
            if (!PROVIDERS[opts.provider]) {
                ui.warn(`'${opts.provider}' CLI ki local list me nahi — phir bhi backend engine try karein gay.`);
            }

            // STEP 1: payload (backend engine pehle, fail ho to local fallback)
            let payload = null;
            let source = '';
            const stop = ui.spinner(`generating ${opts.provider}/${opts.event} payload`);
            try {
                const r = await api.req('/api/payload/generate', {
                    method: 'POST',
                    body: { provider: opts.provider, event: opts.event },
                });
                if (r.status === 200 && r.data) {
                    payload = r.data && r.data.payload ? r.data.payload : r.data;
                    source = 'backend engine';
                }
            } catch {
                // backend engine unavailable — fallback
            }
            if (!payload) {
                payload = localPayload(opts.provider, opts.event);
                source = 'local fallback (offline-safe)';
            }
            stop();
            console.log();
            ui.ok(`Payload ready — ${ui.bold(source)} ${ui.gray(`(${opts.provider}/${opts.event})`)}`);
            if (opts.json) {
                console.log(ui.gray(JSON.stringify(payload, null, 2)));
            }

            // STEP 2: signed delivery — /api/send (secret backend DB me rehta hai)
            const stop2 = ui.spinner(`signed delivery → ${slug}`);
            let r2;
            try {
                r2 = await api.req('/api/send', { method: 'POST', body: { slug, payload } });
            } finally {
                stop2();
            }
            console.log();

            const d = r2.data;
            const bodySaysFail = d && typeof d === 'object' && d.ok === false;
            if (r2.status === 200 && !bodySaysFail) {
                ui.ok('SIGNED DELIVERED  (HMAC-SHA256 verified, 200 OK)');
                if (d && typeof d === 'object' && d.chaosApplied) {
                    console.log('  ' + ui.yellow('Chaos layer bhi chali (chaosApplied: true)'));
                }
                console.log('  ' + ui.gray('App → Analytics tab me live log dekho.'));
            } else if (r2.status === 401) {
                ui.err('SIG REJECTED (401) — endpoint ka secret mismatch.');
                console.log('  ' + ui.gray('Slug sahi hai? Secret app me regenerate to nahi kiya tha?'));
            } else if (r2.status === 500) {
                ui.warn('CHAOS HIT (500) — signature OK tha, chaos ne response tora.');
                console.log('  ' + ui.gray('Ye error nahi bhai — ye FEATURE hai. Security + resilience dono proved.'));
            } else if (bodySaysFail) {
                ui.warn(`Response ${r2.status} lekin ok:false — backend bole: ${JSON.stringify(d).slice(0, 200)}`);
                console.log('  ' + ui.gray('Slug exist karta hai? devpulse endpoints se check karo.'));
            } else {
                ui.warn(`Status ${r2.status} — response:`);
                console.log(
                    ui.gray(
                        (typeof d === 'string' ? d : JSON.stringify(d, null, 2) || '(empty)').slice(0, 400)
                    )
                );
            }
            console.log(
                ui.gray(`  POST ${api.base()}/api/send  →  internal forward  →  /hooks/${slug}`)
            );
            console.log(ui.gray('  Note: CLI direct localhost pe baat karta hai — ngrok sirf GitHub jaise EXTERNAL senders ke liye.'));
        })
    );

/* ---------------- devpulse chaos ---------------- */

program
    .command('chaos <slug>')
    .description('Chaos engine ON/OFF (delay / fake status / hit rate)')
    .option('--on', 'chaos ON')
    .option('--off', 'chaos OFF')
    .option('--delay <ms>', 'response delay milliseconds', (v) => parseInt(v, 10))
    .option('--status <code>', 'fake HTTP status (500, 503, 429...)', (v) => parseInt(v, 10))
    .option('--rate <pct>', 'kitne % requests hit hon (0-100)', (v) => parseInt(v, 10))
    .action(
        run(async (slug, opts) => {
            if (!opts.on && !opts.off) {
                return ui.die('--on ya --off batao (dono nahi).', [
                    'e.g. devpulse chaos hook-abc --on --delay 300 --status 500',
                    'off: devpulse chaos hook-abc --off',
                ]);
            }
            if (opts.on && opts.off) {
                ui.die('--on aur --off ek sath nahi ho sakte bhai.');
            }
            const enabling = !!opts.on;
            if (!enabling && (opts.delay !== undefined || opts.status !== undefined || opts.rate !== undefined)) {
                ui.warn('--off ke sath delay/status/rate ignore kar diye.');
            }

            ui.banner();
            const ref = await api.resolveRef(slug);
            if (ref.listUnavailable) {
                ui.info('List route nahi mila — slug ko direct resource ref ki tarah try kar raha hun.');
            }

            const body = {
                slug,
                id: ref.id,
                // BHAI NOTE: agar tere backend ke field names alag hain to SIRF
                // yahan 1-2 line badalna (chaosEnabled/chaosDelay/chaosStatus/chaosRate)
                chaosEnabled: enabling,
                ...(opts.delay !== undefined ? { chaosDelay: opts.delay } : {}),
                ...(opts.status !== undefined ? { chaosStatus: opts.status } : {}),
                ...(opts.rate !== undefined ? { chaosRate: opts.rate } : {}),
            };

            const stop = ui.spinner(`chaos ${enabling ? 'ON' : 'OFF'} → ${slug}`);
            let r;
            try {
                r = await api.probe('chaos', {
                    paths: api.ROUTES.chaos,
                    methods: ['PATCH', 'POST', 'PUT'],
                    buildBody: () => body,
                    ref: ref.id,
                });
            } finally {
                stop();
            }
            console.log();
            if (r.status >= 200 && r.status < 300) {
                ui.ok(`Chaos ${enabling ? ui.red('ON') : 'OFF'} set via ${r.method} ${r.path}`);
                const flags = [
                    opts.delay !== undefined && `delay ${opts.delay}ms`,
                    opts.status !== undefined && `status ${opts.status}`,
                    opts.rate !== undefined && `rate ${opts.rate}%`,
                ].filter(Boolean);
                if (flags.length) console.log('  ' + ui.gray(flags.join(' | ')));
                console.log('  ' + ui.gray(`Test: devpulse send ${slug} -p github -e push`));
            } else {
                ui.warn(`Route mila (${r.method} ${r.path}) lekin status ${r.status} — body/fields match nahi hue.`);
                console.log(
                    ui.gray('  lib/api.js me chaos body fields apne backend ke model se match karo (chaosEnabled/chaosDelay/...).')
                );
            }
        })
    );

/* ---------------- devpulse logs ---------------- */

program
    .command('logs <slug>')
    .description('Endpoint ki recent deliveries (table, ya --watch ke sath live tail)')
    .option('-n, --limit <n>', 'kitni latest entries', '10')
    .option('--watch', 'live refresh har 2s (Ctrl+C se band)')
    .action(
        run(async (slug, opts) => {
            const limit = Math.max(1, Math.min(50, parseInt(opts.limit, 10) || 10));

            const renderOnce = async (first) => {
                const ref = await api.resolveRef(slug);
                const r = await api.probe('logs', {
                    paths: api.ROUTES.logs,
                    methods: ['GET'],
                    ref: ref.id,
                });
                const arr = Array.isArray(r.data)
                    ? r.data
                    : (r.data && (r.data.logs || r.data.deliveries || r.data.data)) || [];
                const rows = arr.slice(0, limit).map((l) => [
                    cut(String(l.createdAt || l.timestamp || l.time || '').replace('T', ' ').slice(0, 19), 20),
                    String(l.method || (l.payload ? 'POST' : '?')).toUpperCase(),
                    ui.statusColor(l.statusCode ?? l.status ?? '?'),
                    l.sigValid === undefined ? String(l.sig ?? '?') : l.sigValid ? ui.green('OK') : ui.red('FAIL'),
                    l.chaosApplied ? ui.yellow('hit') : ui.gray('-'),
                    // Sprint 10: destination forwarding ka result (➡ badge wali cheez)
                    l.forward
                        ? l.forward.ok
                            ? ui.cyan('→' + (l.forward.status || 'ok'))
                            : ui.red('→fail')
                        : ui.gray('-'),
                    cut(String(l.eventType || l.provider || l.source || ''), 14),
                ]);
                if (opts.watch) process.stdout.write('\x1b[2J\x1b[H');
                if (!opts.watch || first) ui.banner();
                ui.ok(`Last ${rows.length} delivery(ies) — ${slug}`);
                if (!rows.length) {
                    ui.warn('Abhi koi delivery nahi. Bhejo: devpulse send ' + slug);
                } else {
                    ui.table(['TIME', 'METHOD', 'STATUS', 'SIG', 'CHAOS', 'FWD', 'SOURCE'], rows);
                }
            };

            if (!opts.watch) {
                await renderOnce(true);
                return;
            }
            ui.info('Live tail ON — band karne ke liye Ctrl+C.');
            let first = true;
            while (true) {
                try {
                    await renderOnce(first);
                    first = false;
                } catch (e) {
                    console.log(ui.red(e.friendly || e.message));
                }
                await sleep(2000);
            }
        })
    );

/* ---------------- devpulse events ---------------- */

program
    .command('events')
    .description('Supported providers + events list (backend engine se)')
    .action(
        run(async () => {
            ui.banner();
            let printed = false;
            try {
                const r = await api.req('/api/payload/events');
                if (r.status === 200 && r.data) {
                    const data = r.data;
                    const pairs = [];
                    if (Array.isArray(data)) {
                        data.forEach((d) =>
                            pairs.push([d.provider || d.name || '?', Array.isArray(d.events) ? d.events : []])
                        );
                    } else if (data && typeof data === 'object') {
                        for (const [k, v] of Object.entries(data)) {
                            if (Array.isArray(v)) {
                                pairs.push([k, v.map((x) => (typeof x === 'string' ? x : (x && x.name) || '?'))]);
                            } else if (v && typeof v === 'object' && Array.isArray(v.events)) {
                                pairs.push([k, v.events]);
                            }
                        }
                    }
                    if (pairs.length) {
                        ui.ok('Backend payload engine se events:');
                        console.log();
                        pairs.forEach(([p, evs]) => {
                            console.log('  ' + ui.cyan(String(p).padEnd(10)) + ui.gray(evs.join(', ')));
                        });
                        printed = true;
                    }
                }
            } catch {
                // fallback neeche
            }
            if (!printed) {
                ui.warn('Backend engine se list nahi mili — CLI ki local fallback list:');
                console.log();
                for (const [p, evs] of Object.entries(PROVIDERS)) {
                    console.log('  ' + ui.cyan(p.padEnd(10)) + ui.gray(evs.join(', ')));
                }
            }
        })
    );

/* ---------------- devpulse replay (Sprint 8) ---------------- */

program
    .command('replay <slug>')
    .description('Delivery dobara bhejo — naya payload, ya --log <id> se EXACT stored-payload replay')
    .option('-p, --provider <name>', 'github | stripe | shopify (naya payload ke liye)', 'github')
    .option('-e, --event <name>', 'event name', 'push')
    .option('--log <id>', 'asli replay — us logId ka stored payload wapas bhejo')
    .option('--json', 'poora payload print karo')
    .action(
        run(async (slug, opts) => {
            ui.banner();
            const body = { slug };
            if (opts.log) {
                body.logId = opts.log;
                ui.info(`EXACT replay — log ${opts.log} ka stored payload (byte-perfect)`);
            } else {
                let payload = null;
                const stop = ui.spinner(`generating ${opts.provider}/${opts.event} payload`);
                try {
                    const r = await api.req('/api/payload/generate', {
                        method: 'POST',
                        body: { provider: opts.provider, event: opts.event },
                    });
                    if (r.status === 200 && r.data) payload = r.data && r.data.payload ? r.data.payload : r.data;
                } catch {
                    // fallback neeche
                }
                if (!payload) payload = localPayload(opts.provider, opts.event);
                stop();
                body.payload = payload;
                ui.ok(`Payload ready (${opts.provider}/${opts.event})`);
                if (opts.json) console.log(ui.gray(JSON.stringify(payload, null, 2)));
            }

            const stop2 = ui.spinner(`replay → ${slug}`);
            let r2;
            try {
                r2 = await api.req('/api/replay', { method: 'POST', body });
            } finally {
                stop2();
            }
            console.log();
            if (r2.status === 200) {
                ui.ok('REPLAY DELIVERED (signed re-delivery) — Analytics/CLI logs me naya entry dekho');
            } else if (r2.status === 401) {
                ui.err('REPLAY 401 — SIG REJECTED (secret mismatch)');
            } else if (r2.status === 500) {
                ui.warn('REPLAY 500 — Chaos hit (SIG OK tha) — ye FEATURE hai');
            } else {
                ui.warn(`Status ${r2.status} — ${JSON.stringify(r2.data || {}).slice(0, 300)}`);
                console.log('  ' + ui.gray('logs me payload stored hota hai tabhi --log replay chalega'));
            }
        })
    );

/* ---------------- devpulse rules (Sprint 8) ---------------- */

program
    .command('rules <slug>')
    .description('Response Rules — webhook ka custom status/body/delay set karo')
    .option('--show', 'current rules dekho')
    .option('--custom', 'custom mode ON')
    .option('--default', 'default mode (natural response)')
    .option('--status <code>', 'custom status code (100-599)', (v) => parseInt(v, 10))
    .option('--body <json>', 'custom response body (JSON ya plain text)')
    .option('--delay <ms>', 'delay milliseconds (0-60000)', (v) => parseInt(v, 10))
    .action(
        run(async (slug, opts) => {
            ui.banner();
            const nothingSet = !opts.custom && !opts.default && opts.status === undefined && opts.body === undefined && opts.delay === undefined;
            if (opts.show || nothingSet) {
                const r = await api.req(`/api/rules/${encodeURIComponent(slug)}`);
                if (r.status === 200 && r.data && r.data.rule) {
                    ui.ok(`Rules — ${slug}`);
                    ui.kv('Mode', r.data.rule.responseMode || 'default', ui.cyan);
                    ui.kv('Status', String(r.data.rule.responseStatus ?? 200));
                    ui.kv('Delay', String(r.data.rule.responseDelay ?? 0) + 'ms');
                    ui.kv('Body', r.data.rule.responseBody ? cut(r.data.rule.responseBody, 40) : '(natural)');
                } else {
                    ui.warn(`Rules GET ${r.status} — ${JSON.stringify(r.data || {}).slice(0, 200)}`);
                }
                if (nothingSet) return;
            }

            const mode = opts.custom ? 'custom' : opts.default ? 'default' : undefined;
            const body = {};
            if (mode) body.responseMode = mode;
            if (opts.status !== undefined) body.responseStatus = opts.status;
            if (opts.body !== undefined) body.responseBody = opts.body;
            if (opts.delay !== undefined) body.responseDelay = opts.delay;
            if (Object.keys(body).length === 0) {
                return ui.die('Kuch change nahi bheja.', ['--custom --status 201 --body "{\"ok\":true}" --delay 100', '--default', '--show']);
            }
            const r = await api.req(`/api/rules/${encodeURIComponent(slug)}`, { method: 'PUT', body });
            if (r.status === 200 && r.data && r.data.ok !== false) {
                ui.ok(`Rules saved (${body.responseMode || 'update'}) via PUT /api/rules/${slug}`);
                console.log('  ' + ui.gray(`Test: devpulse send ${slug} -e push  →  custom response dekho`));
            } else {
                ui.warn(`Rules save fail (${r.status}) — ${JSON.stringify(r.data || {}).slice(0, 250)}`);
            }
        })
    );

/* ---------------- devpulse dest (Sprint 10: gateway forwarding) ---------------- */

program
    .command('dest <slug> [url]')
    .description('Destination forwarding URL — set/dekho/clear. DevPulse delivery AAPKE server pe forward karta hai')
    .option('--clear', 'forwarding off karo')
    .action(
        run(async (slug, url, opts) => {
            ui.banner();
            if (opts.clear) url = '';

            // URL na diya — sirf current status dekho
            if (url === undefined) {
                const r = await api.req(`/api/destination/${encodeURIComponent(slug)}`);
                const d = r.data || {};
                if (r.status === 200 && d.ok !== false) {
                    ui.kv('Slug', slug, ui.cyan);
                    ui.kv(
                        'Destination',
                        d.destinationUrl ? d.destinationUrl : '(off — delivery sirf DevPulse sandbox pe)',
                        d.destinationUrl ? ui.cyan : ui.gray
                    );
                    console.log('  ' + ui.gray('Set karo: devpulse dest <slug> https://apna-server.ngrok.app/webhooks'));
                    console.log('  ' + ui.gray('Off karo:  devpulse dest <slug> --clear'));
                } else {
                    ui.warn(`Destination route fail (${r.status}) — ${JSON.stringify(d).slice(0, 200)}`);
                    console.log('  ' + ui.gray('server.js me /api/destination mounted hai? (v8 check karo)'));
                }
                return;
            }

            // Validation
            if (url && !/^https?:\/\//i.test(url)) {
                return ui.die('URL http:// ya https:// se shuru hona chahiye.', [
                    'devpulse dest <slug> https://apna-server.ngrok.app/webhooks',
                    'off karo: devpulse dest <slug> --clear',
                ]);
            }

            const stop = ui.spinner(url ? `saving destination → ${url}` : 'clearing destination');
            let r2;
            try {
                r2 = await api.req(`/api/destination/${encodeURIComponent(slug)}`, {
                    method: 'PUT',
                    body: { destinationUrl: url },
                });
            } finally {
                stop();
            }
            console.log();
            if (r2.status === 200 && r2.data && r2.data.ok !== false) {
                if (url) {
                    ui.ok(`Forwarding ON → ${url}`);
                    console.log('  ' + ui.gray('Ab har ACCEPTED (2xx) delivery aapke server pe HMAC-signed forward hogi'));
                    console.log('  ' + ui.gray('Test: devpulse send ' + slug + ' -p stripe -e invoice.paid  →  dashboard pe ➡ FWD badge'));
                } else {
                    ui.ok('Forwarding OFF — delivery sirf DevPulse sandbox pe rahegi');
                }
            } else {
                ui.warn(`Destination save fail (${r2.status}) — ${JSON.stringify(r2.data || {}).slice(0, 250)}`);
            }
        })
    );

/* ---------------- devpulse login / register / whoami / logout (Sprint 11) ---------------- */

// Interactive prompt — flags na mile to terminal pe poochh lo
async function ask(q) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const ans = await rl.question(q);
    rl.close();
    return ans.trim();
}

// login + register dono ka shared flow (backend /api/auth/:mode)
async function authFlow(mode, opts) {
    ui.banner();
    const email = String(opts.email || '').trim() || (await ask('Email: '));
    const password = String(opts.password || '') || (await ask('Password: '));
    if (!email || !password) {
        return ui.die('Email aur password dono chahiye.', [
            'flags se: devpulse ' + mode + ' -e <email> -p <password>',
        ]);
    }
    const stop = ui.spinner(mode === 'login' ? 'login ho raha hai…' : 'account ban raha hai…');
    let r;
    try {
        r = await api.req('/api/auth/' + mode, {
            method: 'POST',
            body: { email, password, name: opts.name || '' },
        });
    } finally {
        stop();
    }
    const d = r.data || {};
    if (r.status === 200 && d.ok && d.token) {
        // token ~/.devpulse-cli.json me — agle se har CLI request pe Bearer header
        save({ token: d.token, email: (d.user && d.user.email) || email });
        ui.ok(mode === 'login' ? 'Login ho gaya!' : 'Account ban gaya + login ho gaya!');
        ui.kv('User', (d.user && d.user.email) || email, ui.cyan);
        console.log('  ' + ui.gray('Token ~/.devpulse-cli.json me save hua (7 din valid)'));
        console.log('  ' + ui.gray('Ab endpoints/create/dest/rules sab commands teri identity se chalenge'));
    } else {
        const errMsg = typeof d.error === 'string' ? d.error : JSON.stringify(d).slice(0, 200);
        ui.warn(`${mode} fail (${r.status}) — ${errMsg}`);
        console.log('  ' + ui.gray('Naya account? devpulse register -e <email> -p <password>'));
    }
}

program
    .command('login')
    .description('DevPulse me login — token save hota hai, phir sab commands usi identity se')
    .option('-e, --email <email>', 'account email')
    .option('-p, --password <password>', 'account password')
    .action(run(async (opts) => authFlow('login', opts)));

program
    .command('register')
    .description('Naya DevPulse account banao (email + password 6+ characters)')
    .option('-e, --email <email>', 'email')
    .option('-p, --password <password>', 'password (6+ characters)')
    .option('-n, --name <name>', 'naam (optional)')
    .action(run(async (opts) => authFlow('register', opts)));

program
    .command('whoami')
    .description('Current login user dekho (token /api/auth/me se verify hota hai)')
    .action(
        run(async () => {
            const cfg = load();
            if (!cfg.token) {
                return ui.die('Login nahi hai — token config me nahi.', [
                    'devpulse login -e <email> -p <password>',
                ]);
            }
            const r = await api.req('/api/auth/me');
            const d = r.data || {};
            if (r.status === 200 && d.ok) {
                ui.banner();
                ui.kv('Email', (d.user && d.user.email) || '—', ui.cyan);
                ui.kv('Naam', (d.user && d.user.name) || '—');
                ui.kv('Joined', d.user && d.user.createdAt ? String(d.user.createdAt).slice(0, 10) : '—');
                ui.kv('Backend', api.base(), ui.gray);
            } else {
                ui.warn(`Token kaam nahi kar raha (${r.status}) — dubara login karo:`);
                console.log('  ' + ui.gray('devpulse login -e <email> -p <password>'));
            }
        })
    );

program
    .command('logout')
    .description('CLI logout — token delete (backend ka account kuch nahi hota)')
    .action(
        run(async () => {
            save({ token: '', email: '' });
            ui.ok('Logout ho gaya — token delete ho gaya.');
        })
    );

/* ---------------- devpulse doctor ---------------- */

program
    .command('doctor')
    .description('Full health check — viva/demo se pehle ye chalao')
    .action(
        run(async () => {
            ui.banner();
            let pass = 0;
            const total = 7; // Config + Backend + Payload + Send + Endpoints + Events + Auth (Sprint 11)
            const check = (name, good, note) => {
                if (good) {
                    pass++;
                    ui.ok(name + (note ? ' ' + ui.gray(note) : ''));
                } else {
                    ui.err(name + (note ? ' ' + ui.gray(note) : ''));
                }
            };

            const cfg = load();
            check('Config file', !!cfg.apiBase, cfg.apiBase ? `apiBase=${cfg.apiBase}` : 'init nahi kiya — `devpulse init`');

            // 1) backend reachable?
            let up = false;
            try {
                const r = await api.req('/api/payload/events');
                up = r.status < 500;
            } catch {
                try {
                    const r2 = await api.req('/');
                    up = r2.status < 500;
                } catch {
                    up = false;
                }
            }
            check('Backend reachable', up, api.base());

            // 2) payload engine mounted?
            let eng = false;
            let engNote = 'backend band hai (upar wali line dekho)';
            if (up) {
                try {
                    const r = await api.req('/api/payload/generate', {
                        method: 'POST',
                        body: { provider: 'github', event: 'ping' },
                    });
                    eng = r.status === 200;
                    engNote = `test generate ${r.status}`;
                } catch (e) {
                    engNote = e.friendly || e.message;
                }
            }
            check('Payload engine', eng, engNote);

            // 3) send route mounted? (koi bhi HTTP response = mounted; connection refused = nahi)
            let snd = false;
            let sndNote = 'backend band hai (upar wali line dekho)';
            if (up) {
                try {
                    const r = await api.req('/api/send', {
                        method: 'POST',
                        body: { slug: 'doctor-ping-nonexistent', payload: { doctor: true } },
                    });
                    snd = true;
                    sndNote = `mounted (fake slug pe ${r.status} — normal hai)`;
                } catch (e) {
                    sndNote = e.friendly || e.message;
                }
            }
            check('Signed send (/api/send)', snd, sndNote);

            // 4) endpoints list route?
            let eps = false;
            let epNote = 'backend band hai (upar wali line dekho)';
            if (up) {
                try {
                    const r = await api.probe('list', { paths: api.ROUTES.list, methods: ['GET'] });
                    eps = true;
                    epNote = `${r.method} ${r.path}`;
                } catch (e) {
                    if (e.attempts) epNote = 'sab candidates 404 — lib/api.js ROUTES me path add karo';
                    else epNote = e.friendly || e.message;
                }
            }
            check('Endpoints list route', eps, epNote);

            // 5) events route?
            let evok = false;
            if (up) {
                try {
                    const r = await api.req('/api/payload/events');
                    evok = r.status === 200;
                } catch {
                    evok = false;
                }
            }
            check('Events list (/api/payload/events)', evok);

            // 6) Sprint 11: auth mounted? (401 bhi chalega — matlab route EXIST karta hai)
            let authOk = false;
            let authNote = 'backend band hai (upar wali line dekho)';
            if (up) {
                try {
                    const r = await api.req('/api/auth/me');
                    if (r.status === 200) {
                        authOk = true;
                        authNote = 'mounted + logged in (' + ((r.data || {}).user || {}).email + ')';
                    } else if (r.status === 401) {
                        authOk = true;
                        authNote = 'mounted — login nahi hai (devpulse login)';
                    } else {
                        authNote = `status ${r.status} — /api/auth mount check karo (server.js v9)`;
                    }
                } catch (e) {
                    authNote = e.friendly || e.message;
                }
            }
            check('Auth (/api/auth/me)', authOk, authNote);

            console.log();
            if (pass === total) {
                console.log(ui.green(`Result: ${pass}/${total} — SAB THEEK BHAI, demo ready`));
            } else {
                console.log(ui.yellow(`Result: ${pass}/${total} — upar wale fail items fix karo`));
            }
        })
    );

program.showHelpAfterError('(help ke liye: devpulse --help)');

program.parseAsync(process.argv).catch((e) => handleErr(e));