/**
 * ============================================================
 *  replay.js — Sprint 8: 1-click Replay (signed re-delivery)
 *  FYP: Muhammad Zakawat + Muhammad Usman | GCU Faisalabad
 *
 *  Route (server.js v6 me mounted: app.use('/api/replay', replayRoutes)):
 *    POST /api/replay
 *    Body: { slug, payload }        — payload ke sath re-delivery
 *       ya { slug, logId }          — log me se stored payload utha ke
 *
 *  DESIGN (viva GOLD):
 *  Replay khud naya signing code nahi likhta — Sprint 6 wala TESTED
 *  path reuse karta hai: internal call POST /api/send (backend DB se
 *  secret uthata hai, HMAC-SHA256 banata hai, raw body forward karta
 *  hai). Ek hi security path, do features (send + replay).
 *  Original payload ko BYTE-PERFECT bheja jata hai (koi mutation nahi).
 * ============================================================
 */
const express = require('express');

const router = express.Router();

// Log model candidates — true replay (logId se payload nikaalna) ke liye.
// Tera Log model ka naam/path alag ho to yahan 1 line add kar do.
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

const PORT = process.env.PORT || 5000;

router.post('/', async (req, res) => {
    try {
        const { slug, payload, logId } = req.body || {};

        // 1) Payload resolve karo: direct payload > logId lookup
        let pl = payload && typeof payload === 'object' && Object.keys(payload).length > 0 ? payload : null;
        let src = 'payload';
        if (!pl && logId) {
            if (!LogModel) {
                return res.status(400).json({
                    ok: false,
                    error:
                        'logId replay ke liye Log model import nahi hua (CANDIDATE_LOG_PATHS check karo) — ya payload direct bhejo',
                });
            }
            let log = null;
            try {
                log = await LogModel.findById(logId).lean();
            } catch (e) {
                // invalid ObjectId — neeche handle
            }
            if (!log) {
                return res.status(404).json({ ok: false, error: `Log '${logId}' nahi mila` });
            }
            pl = (log.payload ?? log.requestBody ?? log.body) || null;
            if (typeof pl === 'string') {
                try {
                    pl = JSON.parse(pl);
                } catch (e) {
                    // string payload — object bana ke bhejna hoga, warna signed send fail hoga
                }
            }
            if (!pl || typeof pl !== 'object') {
                return res.status(404).json({
                    ok: false,
                    error: 'Is log me stored payload nahi mila — replay sirf payload wali deliveries ka hota hai',
                });
            }
            src = 'logId';
        }

        if (!slug || !pl) {
            return res
                .status(400)
                .json({ ok: false, error: 'slug + payload (object) ya logId dono me se kuch chahiye' });
        }

        // 2) Sprint 6 wala tested signed path — internal call /api/send
        const r = await fetch(`http://127.0.0.1:${PORT}/api/send`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ slug, payload: pl }),
        });
        const data = await r.json().catch(() => null);

        // 3) Result pass-through (200 delivered / 401 SIG REJECTED / 500 chaos)
        res.status(r.status).json({
            ok: r.ok && (!data || data.ok !== false),
            replayed: true,
            source: src,
            upstream: data,
        });
    } catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});

module.exports = router;