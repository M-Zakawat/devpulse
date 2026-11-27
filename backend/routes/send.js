// ============================================================
// DevPulse Sprint 6 — Signed Test Sender 🚀
// Payload ko endpoint ke secret se HMAC-SHA256 sign kar ke
// hook URL pe bhejta hai — bilkul GitHub jaisa.
// Secret SIRF server pe rehta hai, browser me kabhi nahi jata.
// ============================================================
const express = require('express');
const crypto = require('crypto');
const Endpoint = require('../models/Endpoint');

const router = express.Router();

// POST /api/send  ->  body: { slug, payload }
router.post('/', async (req, res) => {
    try {
        const { slug, payload } = req.body || {};

        if (!slug || !payload) {
            return res.status(400).json({ error: 'slug aur payload dono zaroori hain' });
        }

        const ep = await Endpoint.findOne({ slug });
        if (!ep) {
            return res.status(404).json({ error: 'Endpoint nahi mila: ' + slug });
        }

        // Body PEHLE string banao, signature USI string pe banao,
        // aur WOHI string bhejo — byte-for-byte same hona chahiye!
        const body = JSON.stringify(payload);
        const headers = { 'Content-Type': 'application/json' };
        let signed = false;

        if (ep.secret && ep.secret.length > 0) {
            const sig =
                'sha256=' +
                crypto.createHmac('sha256', ep.secret).update(body).digest('hex');
            headers['X-Hub-Signature-256'] = sig;
            signed = true;
        }

        // Apne hi server ke hook route pe internal call
        const port = process.env.PORT || 5000;
        const hookUrl = `http://127.0.0.1:${port}/hooks/${slug}`;

        const hookRes = await fetch(hookUrl, {
            method: 'POST',
            headers,
            body, // string hai — Node fetch isko as-is bhejta hai
        });
        const text = await hookRes.text();

        let data = text;
        try { data = JSON.parse(text); } catch (e) { /* plain text tha */ }

        return res.json({ status: hookRes.status, signed, data });
    } catch (err) {
        console.error('❌ Signed send fail:', err.message);
        return res.status(500).json({ error: 'Signed send fail: ' + err.message });
    }
});

module.exports = router;