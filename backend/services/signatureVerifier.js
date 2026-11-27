// =====================================================
// DevPulse - Sprint 6: Signature Verification (HMAC-SHA256)
// GitHub har webhook ko endpoint ke secret se sign karta hai
// Header: X-Hub-Signature-256: sha256=<hex>
// Hum same secret se apna signature banate hain aur dono ko
// timing-safe tarike se compare karte hain (timing attack se bachne ke liye)
// =====================================================
const crypto = require('crypto');

/**
 * verifySignature - aane wale webhook ki signature check karta hai
 * @param {Object} req - Express request (rawBody zaroori hai!)
 * @param {string} secret - endpoint ka webhook secret
 * @returns {{ valid: boolean, reason: string, provided: string|null, expected: string|null }}
 */
function verifySignature(req, secret) {
    const header = req.headers['x-hub-signature-256'] || null;

    // --- Agar endpoint pe secret hi set nahi -> open mode (purane endpoints pe asar na ho) ---
    if (!secret) {
        return { valid: true, reason: 'no-secret-set', provided: header, expected: null };
    }

    // --- Secret set hai lekin request me signature header nahi -> reject ---
    if (!header) {
        return { valid: false, reason: 'missing-signature-header', provided: null, expected: null };
    }

    // --- Raw body ke bina signature calculate hi nahi ho sakta ---
    if (!req.rawBody) {
        return { valid: false, reason: 'raw-body-missing', provided: header, expected: null };
    }

    // --- Apna HMAC-SHA256 banao (same secret se, raw body pe) ---
    const expected =
        'sha256=' + crypto.createHmac('sha256', secret).update(req.rawBody).digest('hex');

    // --- Timing-safe compare (simple === se timing attack ka risk hota hai) ---
    const a = Buffer.from(header);
    const b = Buffer.from(expected);
    const valid = a.length === b.length && crypto.timingSafeEqual(a, b);

    return {
        valid,
        reason: valid ? 'verified' : 'signature-mismatch',
        provided: header,
        expected,
    };
}

module.exports = { verifySignature };