/**
 * ============================================================
 *  responseRules.js — Sprint 8: Response Rules engine (middleware)
 *  FYP: Muhammad Zakawat + Muhammad Usman | GCU Faisalabad
 *
 *  KYA KARTA HAI:
 *  /hooks/:slug pe aane wale webhook ke FINAL response ko intercept
 *  karta hai. Agar endpoint ka mode 'custom' hai to SUCCESS (2xx)
 *  response ko custom status + body + delay se replace kar deta hai.
 *
 *  KAB SAFE HAI (viva GOLD):
 *  - 401 (SIG FAIL) response TOUCH nahi hota — security proof intact
 *  - Chaos wala non-2xx response TOUCH nahi hota — chaos intact
 *  - Rules sirf "success path" ko tune karte hain — matlab chaos ON ho
 *    to chaos jeet-ta hai, custom rules tabhi chalte hain jab webhook
 *    normally 200 deta (teeno features ek sath compose ho sakte hain)
 *
 *  MOUNT (server.js v6 me ho chuka hai):
 *    app.use('/hooks', responseRules);   // webhookRoutes se PEHLE
 *    app.use('/hooks', webhookRoutes);
 *
 *  MODEL NOTE:
 *  Endpoint model me ye 4 fields hone chahiye (schema snippet chat me
 *  diya gaya hai). Agar tera model file ka path alag hai to neeche
 *  CANDIDATE_MODEL_PATHS me 1 line add kar do, ya setEndpointModel()
 *  se manually inject karo.
 * ============================================================
 */

// Endpoint model dhundo — common paths try karo (pehla jo mile wahi)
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
        '⚠️ ResponseRules: Endpoint model import nahi hua. CANDIDATE_MODEL_PATHS me apna model path add karo, ya setEndpointModel(require("<tera-model>")) call karo.'
    );
}

// Tests / custom setup ke liye manual override
const setEndpointModel = (m) => {
    Endpoint = m;
};

// Chhota TTL cache — har webhook request pe DB query na lage (5s)
const cache = new Map();
const TTL = 5000;

async function getRule(slug) {
    if (!slug || !Endpoint) return null;
    const hit = cache.get(slug);
    if (hit && Date.now() - hit.ts < TTL) return hit.rule;
    let rule = null;
    try {
        const ep = await Endpoint.findOne({ slug }).lean();
        if (ep && ep.responseMode === 'custom') {
            rule = {
                status: Number(ep.responseStatus) || 200,
                body: ep.responseBody === undefined ? null : ep.responseBody,
                delay: Number(ep.responseDelay) || 0,
            };
        }
    } catch (e) {
        console.error('⚠️ ResponseRules lookup fail:', e.message);
    }
    cache.set(slug, { rule, ts: Date.now() });
    return rule;
}

// Rules save hote hi cache invalidate (routes/rules.js PUT me call hota hai)
const clearRuleCache = (slug) => {
    if (slug) cache.delete(slug);
    else cache.clear();
};

// Custom body: JSON string ho to parse kar ke bhejo, warna raw text
function maybeJson(body) {
    if (typeof body !== 'string') return body;
    const t = body.trim();
    if (t.startsWith('{') || t.startsWith('[')) {
        try {
            return JSON.parse(t);
        } catch {
            return body;
        }
    }
    return body;
}

/**
 * Express middleware — res.json / res.send ko wrap karta hai.
 * Handler apna natural response bhejta hai; wrapper dekh ke decide
 * karta hai: 2xx + custom mode => replace, warna as-is pass.
 */
async function responseRules(req, res, next) {
    try {
        const slug = String(req.path || '').replace(/^\//, '').split('/')[0];
        const rule = await getRule(slug);
        if (!rule) return next();

        const wrapBody = (origFn) => function (body) {
            // res.statusCode = handler ne jo bhi set kiya (res.status(...) sync set hota hai)
            const code = Number(res.statusCode) || 200;
            // Rules sirf SUCCESS (2xx) path pe — 401 SIG-fail / chaos untouched
            if (code >= 200 && code < 300 && !res.headersSent) {
                const send = () => {
                    res.statusCode = rule.status;
                    const out =
                        rule.body !== null && rule.body !== undefined && rule.body !== ''
                            ? maybeJson(rule.body)
                            : body;
                    return origFn.call(res, out);
                };
                if (rule.delay > 0) {
                    setTimeout(send, rule.delay);
                    return res;
                }
                return send();
            }
            return origFn.call(res, body);
        };

        res.json = wrapBody(res.json);
        res.send = wrapBody(res.send);
        next();
    } catch (e) {
        console.error('⚠️ ResponseRules middleware fail:', e.message);
        next(); // rules KABHI webhook pipeline ko break na karein — safety first
    }
}

module.exports = { responseRules, getRule, setEndpointModel, clearRuleCache, CANDIDATE_MODEL_PATHS };