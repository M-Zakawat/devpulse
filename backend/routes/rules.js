/**
 * ============================================================
 *  rules.js — Sprint 8: Response Rules CRUD
 *  FYP: Muhammad Zakawat + Muhammad Usman | GCU Faisalabad
 *
 *  Routes (server.js v6 me mounted: app.use('/api/rules', rulesRoutes)):
 *    GET /api/rules/:slug  — endpoint ke current rules dekho
 *    PUT /api/rules/:slug  — rules save karo (mode/status/body/delay)
 *
 *  Response Rules = webhook ka RESPONSE tune karna:
 *    - default: webhook handler ka natural response (jaise abhi hai)
 *    - custom : custom status + body + delay (third-party API simulation)
 *
 *  Chaos se fark (viva point): chaos = RANDOM failures (incident sim),
 *  rules = DETERMINISTIC response (behavior sim). Dono compose ho sakte.
 * ============================================================
 */
const express = require('express');
const { getRule, setEndpointModel, CANDIDATE_MODEL_PATHS } = require('../middleware/responseRules');

const router = express.Router();

// Endpoint model — middleware wale hi candidates (ek jagah logic)
let Endpoint = null;
for (const p of CANDIDATE_MODEL_PATHS) {
    try {
        Endpoint = require(p);
        break;
    } catch (e) {
        // agla candidate
    }
}
if (!Endpoint) setEndpointModel(null);

const MODEL_MISSING = {
    ok: false,
    error:
        'Endpoint model import nahi hua — backend/middleware/responseRules.js ke CANDIDATE_MODEL_PATHS me apna model path add karo',
};

function ruleOf(ep) {
    return {
        slug: ep.slug,
        name: ep.name,
        responseMode: ep.responseMode === 'custom' ? 'custom' : 'default',
        responseStatus: ep.responseStatus === undefined ? 200 : ep.responseStatus,
        responseBody: ep.responseBody === undefined ? '' : ep.responseBody,
        responseDelay: ep.responseDelay === undefined ? 0 : ep.responseDelay,
    };
}

// GET /api/rules/:slug — current rules
router.get('/:slug', async (req, res) => {
    try {
        if (!Endpoint) return res.status(500).json(MODEL_MISSING);
        const ep = await Endpoint.findOne({ slug: req.params.slug }).lean();
        if (!ep) {
            return res.status(404).json({ ok: false, error: `Endpoint '${req.params.slug}' nahi mila` });
        }
        const rule = await getRule(req.params.slug); // cache ko bhi warm kar do
        res.json({
            ok: true,
            rule: ruleOf(ep),
            effective: rule, // custom mode me middleware ye apply karega (null = default)
        });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

// PUT /api/rules/:slug — rules save
router.put('/:slug', async (req, res) => {
    try {
        if (!Endpoint) return res.status(500).json(MODEL_MISSING);
        const { responseMode, responseStatus, responseBody, responseDelay } = req.body || {};

        const set = {};
        if (responseMode !== undefined) {
            if (responseMode !== 'default' && responseMode !== 'custom') {
                return res.status(400).json({ ok: false, error: "responseMode 'default' ya 'custom' hona chahiye" });
            }
            set.responseMode = responseMode;
        }
        if (responseStatus !== undefined) {
            const st = Number(responseStatus);
            if (!Number.isFinite(st) || st < 100 || st > 599) {
                return res.status(400).json({ ok: false, error: 'responseStatus 100-599 ke beech ho' });
            }
            set.responseStatus = st;
        }
        if (responseBody !== undefined) {
            if (typeof responseBody !== 'string') {
                return res.status(400).json({ ok: false, error: 'responseBody string hona chahiye (JSON ya plain text)' });
            }
            set.responseBody = responseBody;
        }
        if (responseDelay !== undefined) {
            const dl = Number(responseDelay);
            if (!Number.isFinite(dl) || dl < 0 || dl > 60000) {
                return res.status(400).json({ ok: false, error: 'responseDelay 0-60000 ms ke beech ho' });
            }
            set.responseDelay = dl;
        }

        if (Object.keys(set).length === 0) {
            return res.status(400).json({ ok: false, error: 'Kuch change nahi bheja (responseMode/status/body/delay)' });
        }

        const ep = await Endpoint.findOneAndUpdate({ slug: req.params.slug }, { $set: set }, { new: true }).lean();
        if (!ep) {
            return res.status(404).json({ ok: false, error: `Endpoint '${req.params.slug}' nahi mila` });
        }

        // TTL cache invalidate — agla webhook fresh rule uthaye
        const { clearRuleCache } = require('../middleware/responseRules');
        clearRuleCache(req.params.slug);

        res.json({ ok: true, rule: ruleOf(ep) });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

module.exports = router;