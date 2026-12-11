/**
 * ============================================================
 *  test-destination-server.js — Sprint 10: "USER KA APNA SERVER"
 *  FYP: Muhammad Zakawat + Muhammad Usman | GCU Faisalabad
 *
 *  Ye script DEMO me "third bande ka apna system" ka role play karti hai:
 *  DevPulse isko delivery FORWARD karta hai (gateway model), ye handle
 *  kar ke response deti hai — aur console pe sab kuch pretty print.
 *  ZERO dependencies — plain Node http, koi npm install nahi chahiye.
 *
 *  RUN:
 *    node test-destination-server.js --port 3001 --secret devpulse-secret-123
 *
 *  PHIR:
 *    ngrok http 3001 --domain=<apna-domain>            (user ka apna tunnel)
 *    devpulse dest <slug> https://<domain>/webhooks    (ya dashboard panel)
 *    devpulse send <slug> -p stripe -e invoice.paid
 *
 *  SIGNATURE: DevPulse forward pe X-DevPulse-Signature: sha256=<hex> bhejta
 *  hai (HMAC-SHA256 endpoint secret ke sath) — ye server verify karta hai
 *  (timingSafeEqual) — Sprint 6 wali security story ka LIVE proof.
 * ============================================================
 */
const http = require('http');
const crypto = require('crypto');

// ---- CLI args (zero-dep parsing) ----
const args = process.argv.slice(2);
function arg(name, def) {
    const i = args.indexOf(name);
    return i >= 0 && args[i + 1] ? args[i + 1] : def;
}
const PORT = Number(arg('--port', 3001));
const SECRET = arg('--secret', ''); // endpoint ka wahi secret jo DevPulse me set hai

let count = 0;

const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
        const body = Buffer.concat(chunks);
        const sigHeader = String(req.headers['x-devpulse-signature'] || '');

        // Signature verify — Sprint 6 concept ka live demo
        let verified = null; // null = check nahi hua
        if (SECRET && sigHeader.startsWith('sha256=')) {
            try {
                const expected = crypto
                    .createHmac('sha256', SECRET)
                    .update(body)
                    .digest('hex');
                const given = sigHeader.slice(7);
                verified =
                    given.length === expected.length &&
                    crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(given));
            } catch {
                verified = false;
            }
        }

        count++;
        const time = new Date().toLocaleTimeString();
        console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log(`📥 DELIVERY #${count}   ${time}   ${req.method} ${req.url}`);
        console.log(`   Forwarded-by: ${req.headers['user-agent'] || '?'}`);
        console.log(`   Slug: ${req.headers['x-devpulse-slug'] || '?'}`);
        if (verified === true) console.log('   🔏 Signature: VALID (HMAC-SHA256 match) — asli delivery hai');
        else if (verified === false) console.log('   🔏 Signature: INVALID (mismatch!) — reject karna chahiye tha');
        else console.log('   🔏 Signature: check nahi hua (secret/header missing)');

        if (body.length) {
            const text = body.toString('utf8');
            try {
                console.log(
                    '   Payload:\n' +
                    JSON.stringify(JSON.parse(text), null, 2)
                        .split('\n')
                        .map((l) => '   ' + l)
                        .join('\n')
                );
            } catch {
                console.log('   Payload (raw): ' + text.slice(0, 800));
            }
        }

        // "Handling" — 200 wapas (yehi DevPulse ke FWD badge me 200 dikhata hai)
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
            JSON.stringify({
                ok: true,
                handled: true,
                verified,
                receivedAt: new Date().toISOString(),
            })
        );
        console.log('   ✅ 200 handled — "mera server ne delivery handle kar li"');
    });
});

server.listen(PORT, () => {
    console.log('🧪 Destination server (USER KA APNA SERVER) chal gaya:');
    console.log(`   http://localhost:${PORT}/webhooks`);
    if (!SECRET) {
        console.log('   ⚠️ Secret nahi diya — signature verify nahi hoga. Behtar: --secret <endpoint-ka-secret>');
    }
    console.log('');
    console.log('   Ab isko internet pe dene ke liye (doosre terminal me):');
    console.log(`   ngrok http ${PORT} --domain=<apna-domain>`);
    console.log('');
    console.log('   Phir DevPulse me destination set karo:');
    console.log('   devpulse dest <slug> https://<domain>/webhooks');
});