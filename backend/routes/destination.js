/**
 * ============================================================
 *  destination.js — Sprint 10: Destination URL CRUD
 *  FYP: Muhammad Zakawat + Muhammad Usman | GCU Faisalabad
 *
 *  Routes (server.js v8 me mounted: app.use('/api/destination', destinationRoutes)):
 *    GET /api/destination/:slug            — current destination dekho
 *    PUT /api/destination/:slug            — set/clear karo { destinationUrl }
 *                                            ('' ya khali = forwarding OFF)
 *
 *  GATEWAY MODEL: destination set ho to DevPulse har ACCEPTED (2xx) delivery
 *  user ke apne server pe forward karta hai (middleware/forwarder.js).
 * ============================================================
 */
const express = require('express');
const { clearDestCache, setEndpointModel, CANDIDATE_MODEL_PATHS } = require('../middleware/forwarder');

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
        'Endpoint model import nahi hua — backend/middleware/forwarder.js ke CANDIDATE_MODEL_PATHS me apna model path add karo',
};

// GET /api/destination/:slug — current destination
router.get('/:slug', async (req, res) => {
    try {
        if (!Endpoint) return res.status(500).json(MODEL_MISSING);
        const ep = await Endpoint.findOne({ slug: req.params.slug }).lean();
        if (!ep) {
            return res.status(404).json({ ok: false, error: `Endpoint '${req.params.slug}' nahi mila` });
        }
        res.json({
            ok: true,
            slug: req.params.slug,
            destinationUrl: ep.destinationUrl || '',
            forwarding: Boolean(ep.destinationUrl),
        });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

// PUT /api/destination/:slug — set ya clear { destinationUrl: 'https://...' | '' }
router.put('/:slug', async (req, res) => {
    try {
        if (!Endpoint) return res.status(500).json(MODEL_MISSING);
        const raw = String((req.body || {}).destinationUrl ?? '').trim();

        if (raw && !/^https?:\/\/.+/i.test(raw)) {
            return res
                .status(400)
                .json({ ok: false, error: 'URL http:// ya https:// se shuru hona chahiye' });
        }
        if (raw.length > 2048) {
            return res.status(400).json({ ok: false, error: 'URL bohat lamba hai (2048 se kam rakho)' });
        }

        const ep = await Endpoint.findOneAndUpdate(
            { slug: req.params.slug },
            { $set: { destinationUrl: raw } },
            { new: true }
        ).lean();
        if (!ep) {
            return res
                .status(404)
                .json({ ok: false, error: `Endpoint '${req.params.slug}' nahi mila` });
        }

        // TTL cache invalidate — agla delivery fresh destination uthaye
        clearDestCache(req.params.slug);

        res.json({
            ok: true,
            slug: req.params.slug,
            destinationUrl: ep.destinationUrl || '',
            forwarding: Boolean(raw),
        });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

module.exports = router;