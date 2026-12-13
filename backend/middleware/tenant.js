/**
 * ============================================================
 *  middleware/tenant.js — Sprint 11b: Tenant Isolation (ownership)
 *  FYP: Muhammad Zakawat + Muhammad Usman | GCU Faisalabad
 *
 *  RULE (user ki requirement, word to word):
 *    - Naya user register kare → sirf APNE endpoints dikhen
 *      (kisi aur ke / purane orphan endpoints NAHI)
 *    - Uske khud ke banaye endpoints re-login pe wapas milen
 *
 *  KAISE (bina endpoints route file chhede — wrapper pattern):
 *    Mount: app.use('/api/endpoints', requireAuth) ke BAAD ye lagta hai
 *
 *    1) GET /api/endpoints (list)  → res.json intercept → filter:
 *       sirf wo endpoints jinke ownerId === logged-in user
 *       (ownerId null = purana/orphan = kisi ko NAHI dikhega)
 *    2) POST /api/endpoints (create) → response ke baad endpoint doc pe
 *       ownerId = req.user.id STAMP (async, response ko nahi rokta)
 *    3) /:slug/... sub-routes (logs/chaos/secret) + /api/destination +
 *       /api/rules → pehle ownership check: tera endpoint nahi → 404
 *       (404 not 403 — existence leak na ho, viva GOLD)
 *
 *  REQUIREMENT: models/Endpoint.js schema me ye field honi chahiye:
 *    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
 *  (missing ho to startup pe warning print hogi)
 * ============================================================
 */
const { CANDIDATE_MODEL_PATHS } = require('./forwarder'); // same tolerant candidates reuse

// ---------- Endpoint model ----------
let Endpoint = null;
for (const p of CANDIDATE_MODEL_PATHS) {
    try {
        Endpoint = require(p);
        break;
    } catch (e) {
        // agla candidate
    }
}
if (!Endpoint) {
    console.error('⚠️ Tenant: Endpoint model import nahi hua — CANDIDATE_MODEL_PATHS check karo.');
} else if (Endpoint.schema && !Endpoint.schema.path('ownerId')) {
    console.warn('⚠️ Tenant: Endpoint schema me `ownerId` field NAHI hai — isolation kaam nahi karega!');
    console.warn("   Fix: models/Endpoint.js schema me ye line add karo:");
    console.warn("   ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },");
}

const ID_RE = /^[0-9a-f]{24}$/i; // Mongo ObjectId jaisa lag raha hai?

function tenantOwn(req, res, next) {
    try {
        if (!Endpoint || !req.user || !req.user.id) return next(); // fail-open — pipeline kabhi na toote

        const mount = req.baseUrl || ''; // '/api/endpoints' | '/api/destination' | '/api/rules'
        const seg = String(req.path || '').split('/').filter(Boolean)[0] || ''; // pehla segment

        // ---------- 3) SUB-ROUTE GUARD (/:slug/logs, /:slug/chaos, destination/:slug, rules/:slug) ----------
        if (seg) {
            (async () => {
                try {
                    const q = ID_RE.test(seg) ? { $or: [{ slug: seg }, { _id: seg }] } : { slug: seg };
                    const doc = await Endpoint.findOne(q).lean();
                    if (doc && String(doc.ownerId || '') !== String(req.user.id)) {
                        return res.status(404).json({ ok: false, error: 'Endpoint nahi mila' });
                    }
                    next();
                } catch (e) {
                    console.error('⚠️ Tenant guard fail:', e.message);
                    next(); // fail-open
                }
            })();
            return;
        }

        // Sirf /api/endpoints ke exact root pe list/create logic chalta hai
        if (mount !== '/api/endpoints') return next();

        // ---------- 1) LIST FILTER (GET /api/endpoints) ----------
        if (req.method === 'GET') {
            const mine = (ep) =>
                ep && ep.ownerId && String(ep.ownerId) === String(req.user.id);
            const filterList = (data) => {
                if (!data || typeof data !== 'object') return data;
                if (Array.isArray(data)) return data.filter(mine);
                for (const k of ['endpoints', 'data', 'hooks', 'webhooks', 'result']) {
                    if (Array.isArray(data[k])) {
                        const out = { ...data, [k]: data[k].filter(mine) };
                        if (typeof out.count === 'number') out.count = out[k].length;
                        if (typeof out.total === 'number') out.total = out[k].length;
                        return out;
                    }
                }
                return data;
            };
            const origJson = res.json.bind(res);
            res.json = function (data) {
                return origJson(filterList(data));
            };
            return next();
        }

        // ---------- 2) CREATE STAMP (POST /api/endpoints) ----------
        if (req.method === 'POST') {
            let fired = false;
            const stamp = (body) => {
                if (fired) return;
                fired = true;
                (async () => {
                    try {
                        let id = null;
                        if (body && typeof body === 'object' && !Array.isArray(body)) {
                            const doc = body.endpoint || body.data || body.result || body;
                            if (doc && (doc._id || doc.id)) id = String(doc._id || doc.id);
                        }
                        if (id) {
                            await Endpoint.findByIdAndUpdate(id, { $set: { ownerId: req.user.id } });
                        } else {
                            // Fallback: response me id nahi mila to 15s ke andar bana
                            // latest orphan endpoint usi user ka kar do
                            await Endpoint.findOneAndUpdate(
                                {
                                    $or: [{ ownerId: null }, { ownerId: { $exists: false } }],
                                    createdAt: { $gte: new Date(Date.now() - 15000) },
                                },
                                { $set: { ownerId: req.user.id } },
                                { sort: { createdAt: -1 } }
                            );
                        }
                    } catch (e) {
                        console.error('⚠️ Tenant stamp fail:', e.message);
                    }
                })();
            };
            const wrap = (orig) =>
                function (body) {
                    stamp(body);
                    return orig.call(res, body);
                };
            res.json = wrap(res.json);
            res.send = wrap(res.send);
            const origEnd = res.end.bind(res);
            res.end = function (...args) {
                stamp(null);
                return origEnd(...args);
            };
            return next();
        }

        return next(); // baqi methods as-is
    } catch (e) {
        console.error('⚠️ Tenant fail:', e.message);
        next(); // forwarding/auth KABHI pipeline na toree — safety first
    }
}

module.exports = { tenantOwn };