// frontend/src / SmartPayload.jsx — v3.1(Sprint 6)
// Smart Payload Generator — navy neon theme + SIGNED send + LOCAL fallback
//
// v3.1: ab purana /api/generate route bhi try hota hai (backend me pehle se
// mounted tha — isi wajah se pehle 404 aa raha tha, path mismatch tha).
// v3 upgrade: agar koi backend payload route mila hi nahi (404),
// to Generate FAIL nahi hoga — browser ke andar hi fallback generator
// chal jata hai (same real shapes: GitHub/Stripe/Shopify). Backend route
// mount hone ke baad wahi pehle try hota hai, fallback sirf safety net hai.
//
// Sprint 6: payload seedha /hooks pe nahi jata — pehle backend ke /api/send
// se guzarta hai, wahan endpoint ke secret se HMAC-SHA256 sign hota hai
// (bilkul GitHub jaisa). Secret browser me kabhi nahi jata.

import { useState } from 'react';
import ReactJson from '@microlink/react-json-view';

// Sprint 9: env-based API base (VITE_API_URL), fallback localhost — dev untouched
const API = import.meta.env?.VITE_API_URL || 'http://localhost:5000';

const PROVIDERS = [
    { value: 'github', label: '🐙 GitHub' },
    { value: 'stripe', label: '💳 Stripe' },
    { value: 'shopify', label: '🛍️ Shopify' },
];

const EVENTS = {
    github: ['push', 'pull_request', 'issues', 'star', 'fork', 'ping'],
    stripe: [
        'payment_intent.succeeded',
        'invoice.payment_failed',
        'customer.subscription.updated',
        'checkout.session.completed',
    ],
    shopify: ['orders/create', 'products/create', 'carts/update', 'app/uninstalled'],
};

// ---------- LOCAL fallback generator (backend down ho to bhi kaam kare) ----------
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const ri = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const hx = (n) =>
    Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
const iso = () => new Date(Date.now() - ri(60, 86400) * 1000).toISOString();

const LOCAL = {
    github: {
        push: () => {
            const c1 = hx(40);
            const commits = Array.from({ length: ri(1, 3) }, () => ({
                id: hx(40),
                message: pick([
                    'feat: add webhook signature check',
                    'fix: socket room cleanup on unmount',
                    'chore: bump deps',
                ]),
                timestamp: iso(),
                author: { name: 'zakawat-dev', email: 'dev@devpulse.test' },
                added: ['src/' + hx(5) + '.js'],
                removed: [],
                modified: ['package.json'],
            }));
            return {
                ref: 'refs/heads/main',
                before: hx(40),
                after: c1,
                repository: { id: ri(1e7, 9e7), full_name: 'M-Zakawat/devpulse-demo', default_branch: 'main' },
                pusher: { name: 'zakawat-dev', email: 'dev@devpulse.test' },
                sender: { login: 'zakawat-dev', id: ri(1e5, 9e7), type: 'User' },
                commits,
                head_commit: commits[commits.length - 1],
                forced: false,
            };
        },
        pull_request: () => {
            const num = ri(1, 420);
            return {
                action: pick(['opened', 'synchronize', 'reopened']),
                number: num,
                pull_request: {
                    id: ri(1e8, 9e8),
                    number: num,
                    title: pick(['feat: chaos engine delay injection', 'feat: signed send via /api/send']),
                    body: 'Closes #' + ri(1, 99) + ' — tested locally with DevPulse.',
                    state: 'open',
                    user: { login: 'zakawat-dev', id: ri(1e5, 9e7), type: 'User' },
                    head: { ref: 'feature/' + hx(4), sha: hx(40) },
                    base: { ref: 'main', sha: hx(40) },
                    created_at: iso(),
                    updated_at: iso(),
                    additions: ri(10, 400),
                    deletions: ri(0, 80),
                    changed_files: ri(1, 9),
                },
                repository: { id: ri(1e7, 9e7), full_name: 'M-Zakawat/devpulse-demo', default_branch: 'main' },
                sender: { login: 'zakawat-dev', id: ri(1e5, 9e7), type: 'User' },
            };
        },
        issues: () => {
            const num = ri(1, 150);
            return {
                action: pick(['opened', 'closed', 'reopened']),
                issue: {
                    id: ri(1e8, 9e8),
                    number: num,
                    title: pick(['bug: 401 on replay after secret change', 'feat request: slack alerts']),
                    body: 'Steps to reproduce:\n1. Set secret\n2. Send unsigned POST\n3. Observe 401',
                    state: pick(['open', 'closed']),
                    labels: [{ name: pick(['bug', 'enhancement']), color: hx(6) }],
                    user: { login: 'zakawat-dev', id: ri(1e5, 9e7) },
                    created_at: iso(),
                    updated_at: iso(),
                },
                repository: { id: ri(1e7, 9e7), full_name: 'M-Zakawat/devpulse-demo' },
                sender: { login: 'zakawat-dev', id: ri(1e5, 9e7) },
            };
        },
        star: () => ({
            action: 'created',
            starred_at: iso(),
            repository: { id: ri(1e7, 9e7), full_name: 'M-Zakawat/devpulse-demo', stargazers_count: ri(3, 480) },
            sender: { login: 'zakawat-dev', id: ri(1e5, 9e7) },
        }),
        fork: () => ({
            forkee: { id: ri(1e7, 9e7), full_name: 'octocat/devpulse-demo', fork: true, created_at: iso() },
            repository: { id: ri(1e7, 9e7), full_name: 'M-Zakawat/devpulse-demo' },
            sender: { login: 'zakawat-dev', id: ri(1e5, 9e7) },
        }),
        ping: () => ({
            zen: 'Keep it logically awesome.',
            hook_id: ri(1e7, 9e7),
            hook: { type: 'Repository', active: true, events: ['push', 'pull_request', 'issues'] },
            repository: { id: ri(1e7, 9e7), full_name: 'M-Zakawat/devpulse-demo' },
            sender: { login: 'zakawat-dev', id: ri(1e5, 9e7) },
        }),
    },

    stripe: {
        // Stripe events ka envelope real Stripe jaisa hota hai: evt_ / pi_ / in_ ids
        envelope: (type, obj) => ({
            id: 'evt_' + hx(24),
            object: 'event',
            api_version: '2024-06-20',
            created: Math.floor(Date.now() / 1000),
            type,
            livemode: false,
            pending_webhooks: 1,
            request: { id: 'req_' + hx(14), idempotency_key: null },
            data: { object: obj },
        }),
        'payment_intent.succeeded': function () {
            return this.envelope('payment_intent.succeeded', {
                id: 'pi_' + hx(24),
                object: 'payment_intent',
                amount: ri(1000, 89900),
                currency: 'usd',
                status: 'succeeded',
                customer: 'cus_' + hx(14),
                payment_method: 'pm_card_visa',
                receipt_email: 'dev@devpulse.test',
                metadata: { order_id: 'ORD-' + ri(1000, 9999) },
            });
        },
        'invoice.payment_failed': function () {
            return this.envelope('invoice.payment_failed', {
                id: 'in_' + hx(24),
                object: 'invoice',
                amount_due: ri(900, 9900),
                amount_paid: 0,
                currency: 'usd',
                status: 'open',
                attempt_count: ri(1, 4),
                customer: 'cus_' + hx(14),
                subscription: 'sub_' + hx(14),
            });
        },
        'customer.subscription.updated': function () {
            return this.envelope('customer.subscription.updated', {
                id: 'sub_' + hx(24),
                object: 'subscription',
                status: pick(['active', 'past_due', 'canceled']),
                customer: 'cus_' + hx(14),
                plan: { id: 'price_' + hx(14), amount: ri(500, 9900), currency: 'usd', interval: 'month' },
            });
        },
        'checkout.session.completed': function () {
            return this.envelope('checkout.session.completed', {
                id: 'cs_test_' + hx(24),
                object: 'checkout.session',
                mode: 'payment',
                payment_status: 'paid',
                amount_total: ri(1000, 89900),
                currency: 'usd',
                customer_email: 'dev@devpulse.test',
                payment_intent: 'pi_' + hx(24),
            });
        },
    },

    shopify: {
        'orders/create': () => ({
            id: ri(4000000000000, 5999999999999),
            email: 'dev@devpulse.test',
            created_at: iso(),
            updated_at: iso(),
            total_price: (ri(2000, 50000) / 100).toFixed(2),
            financial_status: 'paid',
            currency: 'USD',
            test: true,
            line_items: Array.from({ length: ri(1, 3) }, () => ({
                id: ri(1e8, 9e8),
                title: pick(['Neon Hoodie', 'Dev Tee', 'Mech Keyboard']),
                quantity: ri(1, 3),
                price: (ri(500, 9900) / 100).toFixed(2),
                sku: 'DP-' + hx(6).toUpperCase(),
            })),
            customer: { id: ri(1e8, 9e8), first_name: 'zakawat-dev', email: 'dev@devpulse.test' },
            shipping_address: { city: pick(['Faisalabad', 'Lahore', 'Karachi']), country_code: 'PK' },
        }),
        'products/create': () => ({
            id: ri(6000000000000, 7999999999999),
            title: pick(['DevPulse Sticker Pack', 'Terminal Mug', 'HMAC Hoodie']),
            vendor: 'DevPulse Store',
            product_type: 'Merch',
            status: 'active',
            created_at: iso(),
            tags: 'devpulse, merch',
            variants: [{ id: ri(3e12, 4e12), price: (ri(500, 9900) / 100).toFixed(2), sku: 'DP-' + hx(6).toUpperCase() }],
        }),
        'carts/update': () => ({
            id: ri(2000000000000, 3999999999999),
            token: hx(32),
            updated_at: iso(),
            line_items: [{ id: ri(1e8, 9e8), title: 'Neon Hoodie', quantity: ri(1, 5), price: '59.00' }],
        }),
        'app/uninstalled': () => ({}), // real Shopify ye empty bhejta hai 😄
    },
};

const localGenerate = (provider, event) => {
    const table = LOCAL[provider] || {};
    const fn = table[event];
    return fn ? fn() : { note: 'no local template', provider, event };
};

export default function SmartPayload({ slug }) {
    const [provider, setProvider] = useState('github');
    const [event, setEvent] = useState('pull_request');
    const [payload, setPayload] = useState(null);
    const [genMsg, setGenMsg] = useState('');
    const [genOk, setGenOk] = useState(true);
    const [sendMsg, setSendMsg] = useState('');
    const [sendOk, setSendOk] = useState(true);
    const [busy, setBusy] = useState(false);

    // Provider badla to event list bhi badlo
    const changeProvider = (p) => {
        setProvider(p);
        setEvent(EVENTS[p][0]);
        setPayload(null);
        setGenMsg('');
        setSendMsg('');
    };

    // Generate — pehle backend ke payload engine ko try karo (4 common paths),
    // sab 404 hon to LOCAL fallback: button kabhi dead nahi hota.
    const generatePayload = async () => {
        setBusy(true);
        setGenMsg('');
        setSendMsg('');
        const attempts = [
            { url: `${API}/api/payload/generate`, body: { provider, event } },
            { url: `${API}/api/generate/payload`, body: { provider, event } },
            { url: `${API}/api/generate`, body: { provider, event } },
            { url: `${API}/api/payload`, body: { provider, event } },
            { url: `${API}/api/payloads/generate`, body: { provider, event } },
        ];
        let res = null;
        let lastErr = '';
        for (const a of attempts) {
            try {
                const r = await fetch(a.url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(a.body),
                });
                if (r.ok) { res = r; break; }
                lastErr = `${a.url} -> ${r.status}`;
            } catch (e) {
                lastErr = `${a.url} -> ${e.message}`;
            }
        }

        if (res) {
            try {
                const data = await res.json();
                const p = data?.payload ?? data?.data?.payload ?? data?.data ?? data?.result ?? data;
                setPayload(p);
                setGenOk(true);
                setGenMsg(`✅ ${provider} / ${event} payload ready (backend engine) — ${Object.keys(p || {}).length} top-level fields`);
            } catch (e) {
                setGenOk(false);
                setGenMsg('❌ Backend response parse fail: ' + e.message);
            }
            setBusy(false);
            return;
        }

        // ===== LOCAL fallback — backend route mounted nahi hai =====
        const p = localGenerate(provider, event);
        setPayload(p);
        setGenOk(true);
        setGenMsg(
            `🧠 Backend payload route nahi mila (${lastErr}) — LOCAL fallback generator use hua. ` +
            `Payload bilkul real shape me hai, Send/signed flow bilkul chalega. ` +
            `Backend engine on karne ke liye routes/payload.js + server.js mount line lagao.`
        );
        setBusy(false);
    };

    // Sprint 6 SIGNED SEND — backend ke /api/send ke through
    const sendPayload = async () => {
        if (!payload) { setSendMsg('⚠️ Pehle payload generate karo'); setSendOk(false); return; }
        if (!slug) { setSendMsg('⚠️ Koi endpoint select nahi hai'); setSendOk(false); return; }
        setBusy(true);
        setSendMsg('');
        try {
            const res = await fetch(`${API}/api/send`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ slug, payload }),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) {
                setSendOk(false);
                if (res.status === 404) {
                    setSendMsg('❌ /api/send route nahi mila (404) — backend me send.js mount nahi hai. server.js me ye line lagao: app.use(\'/api/send\', require(\'./routes/send\')); — phir restart');
                } else {
                    setSendMsg(`❌ ${data?.error || 'Send fail — backend check karo'}`);
                }
            } else {
                setSendOk(true);
                const s = data.status;
                const sigTxt = data.signed ? '🔒 signed' : '🔓 open mode';
                if (s >= 200 && s < 300) {
                    setSendMsg(`✅ Status: ${s} — Delivered (${sigTxt}) — dashboard pe SIG OK dekho 👀`);
                } else if (s === 401) {
                    setSendMsg('🔒 Status: 401 — SIG REJECTED (secret mismatch — dono taraf same secret hai?)');
                    setSendOk(false);
                } else if (s === 500) {
                    setSendMsg('💥 Status: 500 — Chaos engine ne 500 mara! ⚡ (matlab SIG pass ho chuka tha)');
                } else {
                    setSendMsg(`📨 Status: ${s} — ${sigTxt}`);
                }
            }
        } catch {
            setSendOk(false);
            setSendMsg('❌ Backend tak request nahi pohanchi — server chal raha hai?');
        }
        setBusy(false);
    };

    return (
        <div className="rounded-xl border border-white/10 bg-white/[0.04] backdrop-blur-xl shadow-[0_8px_32px_rgba(0,0,0,0.35)] p-4">
            {/* Header */}
            <div className="flex items-center justify-between mb-1">
                <h3 className="text-sm font-semibold text-white">🧠 Smart Payload Generator</h3>
                <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-white/85/15 text-white border border-white/20">
                    SPRINT 5 · SIGNED SEND
                </span>
            </div>
            <p className="text-[11px] text-slate-500 mb-3">
                GitHub / Stripe / Shopify jaisi REAL events — ek click me generate + 🔒 signed send (GitHub jaisa HMAC)
            </p>

            {/* Controls */}
            <div className="flex items-center gap-2 flex-wrap">
                <select
                    value={provider}
                    onChange={(e) => changeProvider(e.target.value)}
                    className="bg-[#09090b] border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-white/25"
                >
                    {PROVIDERS.map((p) => (
                        <option key={p.value} value={p.value}>{p.label}</option>
                    ))}
                </select>
                <select
                    value={event}
                    onChange={(e) => setEvent(e.target.value)}
                    className="bg-[#09090b] border border-white/10 rounded-lg px-3 py-2 text-sm outline-none focus:border-white/25"
                >
                    {EVENTS[provider].map((ev) => (
                        <option key={ev} value={ev}>{ev}</option>
                    ))}
                </select>
                <button
                    onClick={generatePayload}
                    disabled={busy}
                    className="bg-white hover:bg-white/90 disabled:opacity-50 text-black font-semibold px-4 py-2 rounded-lg text-sm shadow-[0_0_16px_rgba(255,255,255,0.15)]"
                >
                    ⚡ Generate
                </button>
                <span className="text-[10px] text-slate-500 font-mono">target: /hooks/{slug}</span>
            </div>

            {genMsg && (
                <div className={`mt-2 text-xs ${genOk ? 'text-emerald-400' : 'text-rose-400'}`}>{genMsg}</div>
            )}

            {/* Payload preview */}
            <div className="mt-3 bg-[#09090b] border border-white/10 rounded-lg p-3 max-h-72 overflow-auto">
                {payload ? (
                    <ReactJson src={payload} theme="monokai" collapsed={1} displayDataTypes={false} />
                ) : (
                    <div className="border border-dashed border-white/10 rounded-lg py-6 text-center text-xs text-slate-600">
                        Payload yahan aayega — provider + event select kar ke ⚡ Generate dabao
                    </div>
                )}
            </div>

            {/* Send */}
            <div className="mt-3 flex items-center gap-3 flex-wrap">
                <button
                    onClick={sendPayload}
                    disabled={busy || !payload}
                    className="bg-white hover:bg-white/90 disabled:opacity-50 text-black font-bold px-5 py-2.5 rounded-lg text-sm shadow-[0_8px_30px_rgba(0,0,0,0.45)]"
                >
                    🚀 Send to Endpoint
                </button>
                <span className="text-[10px] text-slate-600">
                    🔒 Sprint 6: ye payload backend se GUZAR ke endpoint ke secret se sign hota hai — secret browser me nahi jata
                </span>
            </div>
            {sendMsg && (
                <div className={`mt-2 text-xs ${sendOk ? 'text-white' : 'text-rose-400'}`}>{sendMsg}</div>
            )}
        </div>
    );
}