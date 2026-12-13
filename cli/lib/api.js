/**
 * api.js — DevPulse backend client (Node 18+ global fetch, zero extra deps)
 *
 * BHAI NOTE (ye samajh lo, viva me kaam aayega):
 * - 100% known routes: POST /api/payload/generate, GET /api/payload/events,
 *   POST /api/send (yehi Sprint 6 wali signed delivery hai).
 * - Sprint 11: /api/auth/login|register + /api/auth/me — login ke baad token
 *   config me save hota hai aur har request pe Bearer header jata hai.
 * - Endpoints CRUD / chaos / logs ke exact paths tera backend kis shape me
 *   rakhta hai, ye CLI pehle se nahi jaanta — is liye probe() har candidate
 *   path try karta hai aur jo PEHLA non-404 respond kare usko cache kar leta hai.
 * - Agar tera path koi aur hai to sirf neeche ROUTES arrays me 1 line add
 *   kar do, kahi aur kuch nahi chhede jaiga.
 */
const { load, save } = require('./config');

const DEFAULT_BASE = 'http://localhost:5000';

const ROUTES = {
    list: ['/api/endpoints', '/api/endpoint', '/api/hooks', '/api/webhooks', '/api/endpoints/all'],
    create: ['/api/endpoints', '/api/endpoint', '/api/hooks', '/api/webhooks'],
    chaos: [
        '/api/endpoints/:id/chaos',
        '/api/endpoints/:id',
        '/api/chaos/:id',
        '/api/chaos',
    ],
    logs: [
        '/api/endpoints/:id/logs',
        '/api/logs/:id',
        '/api/logs',
        '/api/endpoints/:id/deliveries',
        '/api/deliveries/:id',
    ],
};

function base() {
    const cfg = load();
    return String(cfg.apiBase || DEFAULT_BASE).replace(/\/+$/, '');
}

/**
 * Ek HTTP request — friendly errors ke sath.
 * pathname absolute URL bhi ho sakta hai (init command use karta hai).
 */
async function req(pathname, { method = 'GET', body, timeoutMs = 6000 } = {}) {
    const target = pathname.startsWith('http') ? pathname : base() + pathname;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    // Sprint 11: login ho to HAR request pe JWT token jata hai (endpoints/dest/rules
    // ab backend pe protected hain — bina token 401 aata hai)
    const headers = body !== undefined ? { 'Content-Type': 'application/json' } : {};
    const cfg = load();
    if (cfg.token) headers.Authorization = `Bearer ${cfg.token}`;
    try {
        const res = await fetch(target, {
            method,
            headers,
            body: body !== undefined ? JSON.stringify(body) : undefined,
            signal: ctrl.signal,
        });
        const text = await res.text();
        let data = null;
        try {
            data = text ? JSON.parse(text) : null;
        } catch {
            data = text; // JSON nahi tha (HTML error page etc) — raw text hi de do
        }
        return { status: res.status, data };
    } catch (err) {
        if (err.name === 'AbortError') {
            err.friendly = `Timeout (${timeoutMs}ms) — backend slow ya band hai?`;
        } else if (err.cause && err.cause.code === 'ECONNREFUSED') {
            err.friendly =
                'ECONNREFUSED — backend chal nahi raha. backend/ me `npm start`, ya project root ka devpulse-start.bat double-click.';
        } else if (err.cause && err.cause.code === 'ENOTFOUND') {
            err.friendly = 'ENOTFOUND — URL galat lagta hai. Fix: `devpulse init -u http://localhost:5000`';
        }
        throw err;
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Candidate routes try karo, pehla non-404 jeet gaya (wo route EXIST karta hai).
 * 404 = "path hi galat" maan ke agla candidate. Network error = backend issue,
 * probing turant rok dete hain (kyunki kisi bhi path pe hoga hi nahi).
 *
 * Cache: cache[op] = { paths: [template], method } — agla run fast path pe.
 */
async function probe(op, { paths, methods = ['GET'], buildBody, ref = '' } = {}) {
    const cfg = load();
    const cache = cfg.routeCache || {};
    const hit = cache[op];
    const templates =
        hit && Array.isArray(hit.paths)
            ? [...hit.paths, ...paths.filter((p) => !hit.paths.includes(p))]
            : paths.slice();
    const methodList =
        hit && hit.method ? [hit.method, ...methods.filter((m) => m !== hit.method)] : methods.slice();

    const attempts = [];
    for (const tpl of templates) {
        const p = tpl.replace(':id', encodeURIComponent(String(ref || '')));
        for (const method of methodList) {
            const body = method === 'GET' ? undefined : buildBody ? buildBody(p, method) : undefined;
            const r = await req(p, { method, body });
            attempts.push(`${method} ${p} -> ${r.status}`);
            if (r.status !== 404) {
                cache[op] = { paths: [tpl], method };
                save({ routeCache: cache });
                return Object.assign(r, { path: p, template: tpl, method });
            }
        }
    }
    const e = new Error('route-probe-failed');
    e.attempts = attempts;
    throw e;
}

/**
 * slug ko backend ka resource ref bana do (Mongo _id ya slug hi).
 * List route se endpoint dhundo; list route hi na mile to slug ko direct
 * ref ki tarah use karo (kai backends :id me slug accept karti hain).
 */
async function resolveRef(slug) {
    try {
        const r = await probe('list', { paths: ROUTES.list, methods: ['GET'] });
        const arr = Array.isArray(r.data)
            ? r.data
            : (r.data && (r.data.endpoints || r.data.data || r.data.hooks || r.data.webhooks)) || [];
        const found = arr.find(
            (e) => e && (e.slug === slug || e._id === slug || e.id === slug || e.name === slug)
        );
        if (!found) {
            const e = new Error('endpoint-not-found');
            e.slug = slug;
            throw e;
        }
        return { id: found._id || found.id || found.slug, endpoint: found };
    } catch (err) {
        if (err.attempts) return { id: slug, endpoint: null, listUnavailable: true };
        throw err;
    }
}

module.exports = { base, req, probe, resolveRef, ROUTES, DEFAULT_BASE };