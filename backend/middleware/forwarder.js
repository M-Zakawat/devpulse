/**
 * ============================================================
 *  forwarder.js — Sprint 10: Destination Forwarding engine
 *  FYP: Muhammad Zakawat + Muhammad Usman | GCU Faisalabad
 *
 *  GATEWAY MODEL (viva GOLD — tera asli vision):
 *  DevPulse sirf apne sandbox pe response check nahi karta — ye ACCEPTED
 *  delivery USER ke APNE server (destination URL) pe HMAC-signed FORWARD
 *  karta hai, aur destination ka result (status/latency) log pe record
 *  karta hai — taki user dekh sake "mera server ne handle kiya ya nahi".
 *  (Hookdeck/Svix jaise production webhook platforms ka yehi model hai)
 *
 *  FLOW:
 *    1. /hooks/:slug pe request aati hai
 *    2. Ye middleware slug ka destination pehle se lookup start karta hai
 *       (race-free — response ke waqt tak tayyar)
 *    3. Response hone pe (res.json/send/end wrap) decide hota hai:
 *       - destination set NAHI → kuch nahi (zero risk, purani raftaar)
 *       - status NON-2xx (401 SIG-fail / chaos 500 / custom reject) →
 *         forward NAHI — failed delivery destination tak nahi jati
 *       - status 2xx (accepted) → BACKGROUND forward:
 *         original body + X-DevPulse-Signature (HMAC-SHA256, GitHub format)
 *         → result log pe $set + socket 'log-forward' (live badge)
 *
 *  INTERPLAY (viva GOLD):
 *    - Stripe ko response = rules/chaos se tuned (Sprint 8 wala, unchanged)
 *    - Forwarding = DevPulse ka asli kaam, accept hone ke turant baad
 *    - Rules ka DELAY response ko rokta hai; forward acceptance pe hi
 *      async chal jata hai (provider ko jaldi jawab = production best
 *      practice — Hookdeck/Svix bhi async ack karte hain)
 *
 *  MOUNT (server.js v8 me ho chuka):
 *    app.use('/hooks', responseRules);  // Sprint 8 (pehle)
 *    app.use('/hooks', forwarder);      // Sprint 10 (yeh)
 *    app.use('/hooks', webhookRoutes);  // asli receiver (aakhir)
 * ============================================================
 */
const crypto = require('crypto');

// ---------- Endpoint model dhundo (responseRules wala tolerant pattern) ----------
let Endpoint = null;
const CANDIDATE_MODEL_PATHS = [
    '../models/Endpoint',
    '../models/endpoint',
    '../models/Endpoints',
    '../models/webhookEndpoint',
    '../models/WebhookEndpoint',
];
for (const p of CANDIDATE_MODEL_PATHS) {
    try {
        Endpoint = require(p);
        break;
    } catch (e) {
        // agla candidate
    }
}
if (!Endpoint) {
    console.error(
        '⚠️ Forwarder: Endpoint model import nahi hua — CANDIDATE_MODEL_PATHS me apna model path add karo.'
    );
}

// ---------- Log model (forward result record karne ke liye) ----------
let LogModel = null;
const CANDIDATE_LOG_PATHS = [
    '../models/WebhookLog',
    '../models/webhookLog',
    '../models/WebhookLogs',
    '../models/Log',
    '../models/log',
    '../models/Delivery',
];
for (const p of CANDIDATE_LOG_PATHS) {
    try {
        LogModel = require(p);
        break;
    } catch (e) {
        // agla candidate
    }
}

// Tests / custom setup ke liye manual override
const setEndpointModel = (m) => {
    Endpoint = m;
};

// ---------- TTL cache — har request pe DB query na lage (5s) ----------
const cache = new Map();
const TTL = 5000;
const TIMEOUT_MS = 10000; // destination ka max intezar

async function getDest(slug) {
    if (!slug || !Endpoint) return null;
    const hit = cache.get(slug);
    if (hit && Date.now() - hit.ts < TTL) return hit.dest || null;
    let dest = null;
    try {
        const ep = await Endpoint.findOne({ slug }).lean();
        const url = ep && ep.destinationUrl ? String(ep.destinationUrl).trim() : '';
        if (url && /^https?:\/\/.+/i.test(url)) {
            dest = { url, secret: ep.secret || ep.webhookSecret || '' };
        }
    } catch (e) {
        console.error('⚠️ Forwarder lookup fail:', e.message);
    }
    cache.set(slug, { dest, ts: Date.now() });
    return dest;
}

// Destination save hote hi cache invalidate (routes/destination.js PUT me call hota hai)
const clearDestCache = (slug) => {
    if (slug) cache.delete(slug);
    else cache.clear();
};

// HMAC-SHA256 — GitHub ke X-Hub-Signature-256 format jaisa (sha256=<hex>)
function sign(secret, bodyBuf) {
    if (!secret) return null;
    return 'sha256=' + crypto.createHmac('sha256', secret).update(bodyBuf).digest('hex');
}

// Asli forward — destination ko original body + signature ke sath POST
async function forwardToDest(dest, ctx) {
    const started = Date.now();
    const body = ctx.rawBody && ctx.rawBody.length ? Buffer.from(ctx.rawBody) : null;
    const headers = {
        'User-Agent': 'DevPulse-Forwarder/1.0',
        'X-DevPulse-Slug': ctx.slug || '',
        'Content-Type': ctx.contentType || 'application/json',
    };
    const sig = sign(dest.secret, body || Buffer.alloc(0));
    if (sig) headers['X-DevPulse-Signature'] = sig;

    let status = 0;
    let ok = false;
    let error = null;
    try {
        const opts = {
            method: ctx.method,
            headers,
            signal: AbortSignal.timeout(TIMEOUT_MS), // Node 18+ — 10s ke baad chord do
        };
        if (ctx.method !== 'GET' && ctx.method !== 'HEAD' && body) opts.body = body;
        const r = await fetch(dest.url, opts);
        status = r.status;
        ok = r.status >= 200 && r.status < 300;
        try {
            await r.arrayBuffer(); // destination ka response khali karo (connection free)
        } catch {
            // ignore
        }
    } catch (e) {
        error =
            e && (e.name === 'TimeoutError' || e.name === 'AbortError')
                ? `timeout (${TIMEOUT_MS}ms)`
                : (e && e.message) || 'network error';
    }
    return {
        url: dest.url,
        method: ctx.method,
        status,
        ms: Date.now() - started,
        ok,
        error,
        at: new Date().toISOString(),
    };
}

// Result ko latest log pe record karo + socket pe live badge bhejo
async function record(ctx, result, app) {
    const io = app && app.get ? app.get('socketio') : null;
    if (LogModel) {
        try {
            const since = new Date(Date.now() - 30000); // aakhri 30s ki delivery hi
            const doc = await LogModel.findOneAndUpdate(
                { slug: ctx.slug, createdAt: { $gte: since } },
                { $set: { forward: result } },
                { sort: { createdAt: -1 }, new: true }
            ).lean();
            if (io) {
                io.to(ctx.slug).emit('log-forward', {
                    logId: doc ? doc._id : null,
                    slug: ctx.slug,
                    forward: result,
                });
            }
            if (!doc) {
                console.warn(
                    '⚠️ Forwarder: log doc nahi mila (Log schema me `forward` field + createdAt timestamps check karo)'
                );
            }
        } catch (e) {
            console.error('⚠️ Forward record fail:', e.message);
        }
    } else {
        console.warn('⚠️ Forwarder: Log model nahi mila — CANDIDATE_LOG_PATHS me apna model add karo');
        if (io) {
            io.to(ctx.slug).emit('log-forward', { logId: null, slug: ctx.slug, forward: result });
        }
    }
}

/**
 * Express middleware — response ke waqt decide karta hai forward karna hai ya nahi.
 * Sirf 2xx (accepted) deliveries forward hoti hain — 401 security reject aur
 * chaos failure destination tak NAHI jati (provider jaisa hi behavior).
 */
function forwarder(req, res, next) {
    try {
        const slug = String(req.path || '').replace(/^\//, '').split('/')[0];
        const destPromise = getDest(slug); // lookup abhi start — race-free
        const ctxBase = {
            slug,
            rawBody: req.rawBody || Buffer.alloc(0),
            method: (req.method || 'POST').toUpperCase(),
            contentType: req.headers ? req.headers['content-type'] : null,
        };
        let fired = false; // json -> send -> end chain me ek hi dafa fire ho

        const tryForward = (statusCode) => {
            if (fired) return;
            fired = true;
            (async () => {
                try {
                    const dest = await destPromise;
                    if (!dest) return; // destination set nahi — nothing to do
                    if (statusCode < 200 || statusCode >= 300) return; // sirf accepted (2xx)
                    const result = await forwardToDest(dest, ctxBase);
                    await record(ctxBase, result, req.app);
                } catch (e) {
                    console.error('⚠️ Forward fail:', e.message); // forwarding KABHI pipeline na tore
                }
            })();
        };

        // res.json / res.send / res.end ko wrap — handler ka status dekh ke decide
        const wrapFn = (origFn) =>
            function (body) {
                tryForward(Number(res.statusCode) || 200);
                return origFn.call(res, body);
            };
        res.json = wrapFn(res.json);
        res.send = wrapFn(res.send);
        const origEnd = res.end.bind(res);
        res.end = function (...args) {
            tryForward(Number(res.statusCode) || 200);
            return origEnd(...args);
        };

        next();
    } catch (e) {
        console.error('⚠️ Forwarder fail:', e.message);
        next(); // forwarding KABHI webhook pipeline ko break na kare — safety first
    }
}

module.exports = { forwarder, getDest, setEndpointModel, clearDestCache, CANDIDATE_MODEL_PATHS };