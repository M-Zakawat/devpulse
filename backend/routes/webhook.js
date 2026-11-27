// ============================================================
// DevPulse - Webhook Receiver (/hooks/:slug) — Sprint 6
// SAB methods: GET, POST, PUT, PATCH, DELETE...
// Flow: Endpoint dhoondo -> SIGNATURE VERIFY -> Chaos -> Log save -> Socket emit -> Response
// ============================================================
const express = require('express');
const router = express.Router();
const Endpoint = require('../models/Endpoint');
const WebhookLog = require('../models/WebhookLog');
const { verifySignature } = require('../services/signatureVerifier'); // Sprint 6

// router.all = har HTTP method pakarta hai
router.all('/:slug', async (req, res) => {
    try {
        // ---------- 1) Endpoint dhoondo ----------
        const endpoint = await Endpoint.findOne({ slug: req.params.slug });
        if (!endpoint) {
            return res.status(404).json({ message: 'Ye webhook URL maujood nahi hai!' });
        }

        // ---------- 2) SIGNATURE VERIFICATION (Sprint 6 - sab se pehle!) ----------
        // Security rule: signature galat = request yahin khatam.
        // Chaos engine aur normal processing tak nahi pohanchegi.
        const sig = verifySignature(req, endpoint.secret);

        // ---------- 3) CHAOS ENGINE (sirf VALID requests pe chalega) ----------
        let statusCode = 200;
        let chaosApplied = false;

        if (!sig.valid) {
            // Fake / tampered request -> 401 reject
            statusCode = 401;
        } else if (endpoint.chaos && endpoint.chaos.enabled) {
            chaosApplied = true;

            // Layer 1: DELAY injection (setTimeout promise hold)
            if (endpoint.chaos.delayMs > 0) {
                await new Promise((resolve) => setTimeout(resolve, endpoint.chaos.delayMs));
            }

            // Layer 2: FORCE STATUS override
            if (endpoint.chaos.forcedStatus) {
                statusCode = endpoint.chaos.forcedStatus;
            }
        }

        // ---------- 4) X-RAY SNAPSHOT (log save - rejected attempts bhi!) ----------
        const log = await WebhookLog.create({
            endpoint: endpoint._id,
            slug: endpoint.slug,
            method: req.method,
            path: req.originalUrl,
            headers: req.headers,
            query: req.query,
            body: req.body || {},
            statusCode,
            chaosApplied,
            // Sprint 6: signature ka result log me fix
            sigValid: sig.valid,
            sigReason: sig.reason,
        });

        // ---------- 5) REAL-TIME EMIT (us endpoint ke room me) ----------
        const io = req.app.get('socketio');
        if (io) {
            io.to(endpoint.slug).emit('new-webhook', log);
            console.log(
                `Webhook [${req.method}] /hooks/${endpoint.slug} -> ${statusCode}` +
                `${chaosApplied ? ' (CHAOS)' : ''}` +
                `${!sig.valid ? ' (SIG REJECTED)' : ''}`
            );
        }

        // ---------- 6) RESPONSE ----------
        if (!sig.valid) {
            return res.status(401).json({
                received: true,
                signature: sig.reason,
                message: 'Signature verify nahi hua - request reject ho gayi (401)',
            });
        }

        res.status(statusCode).json({
            received: true,
            chaos: chaosApplied,
            signature: sig.reason,
            message: chaosApplied
                ? `Chaos applied! Status ${statusCode} forced kiya gaya`
                : 'Webhook receive ho gaya',
        });
    } catch (err) {
        console.error('Webhook receive error:', err.message);
        res.status(500).json({ message: 'Webhook process nahi hua' });
    }
});

module.exports = router;