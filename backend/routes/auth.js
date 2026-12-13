/**
 * ============================================================
 *  routes/auth.js — Sprint 11: Register / Login / Me
 *  FYP: Muhammad Zakawat + Muhammad Usman | GCU Faisalabad
 *
 *  MOUNT (server.js v9 me ho chuka): app.use('/api/auth', authRoutes)
 *
 *  Routes:
 *    POST /api/auth/register  { name?, email, password }  → { ok, token, user }
 *    POST /api/auth/login     { email, password }         → { ok, token, user }
 *    GET  /api/auth/me        (Bearer token)              → { ok, user }
 *
 *  SECURITY (viva GOLD):
 *  - bcryptjs: password hash (10 salt rounds) — plain password kabhi
 *    DB me nahi jata; bcrypt.compare timing-safe hai
 *  - Login fail pe generic message ("Email ya password galat") —
 *    attacker ko pata na chale ke email exist karta hai ya nahi
 *  - JWT sign hone ke baad server ko user session yaad rakhni nahi
 *    parti — stateless auth (production pattern)
 * ============================================================
 */
const express = require('express');
const bcrypt = require('bcryptjs');
const { signToken, requireAuth } = require('../middleware/auth');

const router = express.Router();

// ---------- User model import (tolerant pattern — pichhle sprints wala) ----------
let User = null;
for (const p of ['../models/User', '../models/user', '../models/users']) {
    try {
        User = require(p);
        break;
    } catch (e) {
        // agla candidate
    }
}
if (!User) {
    // Fallback: agar models/User.js copy karna bhool gaye to bhi project
    // crash NAHI hoga — yahin inline model bana lete hain (console warning ke sath)
    const mongoose = require('mongoose');
    const userSchema = new mongoose.Schema(
        {
            name: { type: String, default: '', trim: true },
            email: { type: String, required: true, unique: true, lowercase: true, trim: true },
            passwordHash: { type: String, required: true },
        },
        { timestamps: true }
    );
    userSchema.methods.toJSON = function () {
        const obj = this.toObject();
        delete obj.passwordHash;
        delete obj.__v;
        return obj;
    };
    User = mongoose.models.User || mongoose.model('User', userSchema);
    console.log('ℹ️ Auth: models/User.js nahi mili — inline User model use ho raha hai (copy karna better hai)');
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ---------- POST /api/auth/register ----------
router.post('/register', async (req, res) => {
    try {
        const body = req.body || {};
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        const name = String(body.name || '').trim().slice(0, 60);

        if (!EMAIL_RE.test(email)) {
            return res.status(400).json({ ok: false, error: 'Email sahi nahi lag raha' });
        }
        if (password.length < 6) {
            return res
                .status(400)
                .json({ ok: false, error: 'Password kam se kam 6 characters ka rakho' });
        }

        const exists = await User.findOne({ email }).lean();
        if (exists) {
            return res
                .status(409)
                .json({ ok: false, error: 'Ye email pehle se registered hai — login karo' });
        }

        const passwordHash = await bcrypt.hash(password, 10);
        const user = await User.create({ name, email, passwordHash });
        // user.toJSON override ki wajah se passwordHash response me nahi jata
        return res.json({ ok: true, token: signToken(user), user });
    } catch (e) {
        if (e && e.code === 11000) {
            // unique index ka race — dobara check, same friendly message
            return res
                .status(409)
                .json({ ok: false, error: 'Ye email pehle se registered hai — login karo' });
        }
        return res.status(500).json({ ok: false, error: e.message });
    }
});

// ---------- POST /api/auth/login ----------
router.post('/login', async (req, res) => {
    try {
        const body = req.body || {};
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');

        const user = await User.findOne({ email });
        if (!user) {
            // generic message — email exist karta hai ya nahi, ye leak nahi hota
            return res.status(401).json({ ok: false, error: 'Email ya password galat hai' });
        }
        const match = await bcrypt.compare(password, user.passwordHash || '');
        if (!match) {
            return res.status(401).json({ ok: false, error: 'Email ya password galat hai' });
        }
        return res.json({ ok: true, token: signToken(user), user });
    } catch (e) {
        return res.status(500).json({ ok: false, error: e.message });
    }
});

// ---------- GET /api/auth/me (token se apni info — CLI whoami use karta hai) ----------
router.get('/me', requireAuth, async (req, res) => {
    try {
        const user = await User.findById(req.user.id);
        if (!user) return res.status(404).json({ ok: false, error: 'User nahi mila' });
        return res.json({ ok: true, user });
    } catch (e) {
        return res.status(500).json({ ok: false, error: e.message });
    }
});

module.exports = router;