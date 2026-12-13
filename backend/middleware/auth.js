
/**
 * ============================================================
 *  middleware/auth.js — Sprint 11: JWT Auth middleware
 *  FYP: Muhammad Zakawat + Muhammad Usman | GCU Faisalabad
 *
 *  FLOW:
 *    login/register → signToken() → JWT banta hai (7 din valid)
 *    har PROTECTED API call → requireAuth() → Bearer token verify
 *    → req.user = { id, email } set → aage wale handler ke liye
 *
 *  VIVA GOLD (concept):
 *  - JWT = signed identity proof. Server ko session store nahi
 *    rakhna parta (STATELESS auth) — token khud hi user ki info
 *    + signature rakhta hai. Hookdeck/Svix jaise platforms bhi
 *    token-based auth hi use karte hain.
 *  - Token header me aata hai: Authorization: Bearer <token>
 *  - Galat/expired token → 401 → frontend login page pe wapas
 * ============================================================
 */
const jwt = require('jsonwebtoken');

// JWT_SECRET .env me daal do (production ke liye ZAROORI) —
// fallback sirf local dev ke liye taake zero-config chale
const JWT_SECRET = process.env.JWT_SECRET || 'devpulse-dev-secret-change-me';
const JWT_EXPIRES = process.env.JWT_EXPIRES || '7d';

// login/register response ke liye token banao
function signToken(user) {
    return jwt.sign(
        { id: user._id ? String(user._id) : user.id, email: user.email },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES }
    );
}

// Express middleware — protected routes ke aage lagta hai (server.js v9 mounts)
function requireAuth(req, res, next) {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) {
        return res
            .status(401)
            .json({ ok: false, error: 'Unauthorized — pehle login karo (token nahi mila)' });
    }
    try {
        const payload = jwt.verify(token, JWT_SECRET);
        req.user = { id: payload.id, email: payload.email };
        next();
    } catch (e) {
        const msg =
            e.name === 'TokenExpiredError'
                ? 'Token expire ho gaya — dubara login karo'
                : 'Token invalid — dubara login karo';
        return res.status(401).json({ ok: false, error: msg });
    }
}

module.exports = { requireAuth, signToken, JWT_SECRET };