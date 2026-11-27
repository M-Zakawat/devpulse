// backend/routes/payload.js — Smart Payload Generator engine (Sprint 5 fix)
// ---------------------------------------------------------------
// Ye backend ka payload generation engine hai — GitHub / Stripe / Shopify
// ki REAL event shapes ke templates yahan hain. Har generate pe naya
// random id / timestamp / email banta hai, is liye har payload fresh lagta hai.
//
// MOUNT kaise kare (server.js me sirf 1 line):
//   app.use('/api/payload', require('./routes/payload'));
// Phir backend restart:  node server.js
//
// Endpoints:
//   GET  /api/payload/events            -> available providers + events list
//   POST /api/payload/generate          -> { provider, event } body se fresh payload
// ---------------------------------------------------------------

const express = require('express');
const router = express.Router();

// ---------- chhote helpers ----------
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const hex = (n) =>
    Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
const ts = (agoSec = randInt(60, 86400)) =>
    new Date(Date.now() - agoSec * 1000).toISOString();
const stripeTs = () => Math.floor(Date.now() / 1000) - randInt(60, 86400);
const username = () => pick(['zakawat-dev', 'usman-codes', 'octocat', 'torvalds-fan', 'sindresorhus']);
const email = (u) => `${u}@devpulse.test`;

// ---------- GITHUB templates (real GitHub webhook shape) ----------
const githubRepo = () => ({
    id: randInt(10000000, 99999999),
    node_id: 'R_' + hex(14).toUpperCase(),
    name: 'devpulse-demo',
    full_name: 'M-Zakawat/devpulse-demo',
    private: false,
    html_url: 'https://github.com/M-Zakawat/devpulse-demo',
    description: 'Demo repo for DevPulse webhook testing',
    fork: false,
    default_branch: 'main',
    stargazers_count: randInt(3, 480),
    language: 'JavaScript',
});

const githubUser = () => {
    const u = username();
    return {
        login: u,
        id: randInt(100000, 99999999),
        node_id: 'MDQ6VXNlcj' + hex(8).toUpperCase(),
        avatar_url: `https://avatars.githubusercontent.com/u/${randInt(1, 99999999)}?v=4`,
        type: 'User',
    };
};

const GITHUB = {
    push: () => {
        const commits = Array.from({ length: randInt(1, 3) }, () => ({
            id: hex(40),
            tree_id: hex(40),
            distinct: true,
            message: pick([
                'feat: add webhook signature check',
                'fix: socket room cleanup on unmount',
                'chore: bump deps',
                'docs: update README for Sprint 6',
            ]),
            timestamp: ts(),
            url: `https://github.com/M-Zakawat/devpulse-demo/commit/${hex(40)}`,
            author: { name: username(), email: 'dev@devpulse.test' },
            added: ['src/' + hex(6) + '.js'],
            removed: [],
            modified: ['package.json'],
        }));
        return {
            ref: 'refs/heads/main',
            before: hex(40),
            after: commits[commits.length - 1].id,
            repository: githubRepo(),
            pusher: { name: username(), email: 'dev@devpulse.test' },
            sender: githubUser(),
            commits,
            head_commit: commits[commits.length - 1],
            compare: `https://github.com/M-Zakawat/devpulse-demo/compare/${hex(8)}...${hex(8)}`,
            forced: false,
            created: false,
            deleted: false,
        };
    },

    pull_request: () => {
        const author = githubUser();
        const num = randInt(1, 420);
        return {
            action: pick(['opened', 'synchronize', 'reopened']),
            number: num,
            pull_request: {
                id: randInt(100000000, 999999999),
                node_id: 'PR_kwDOG' + hex(8).toUpperCase(),
                number: num,
                title: pick([
                    'feat: chaos engine delay injection',
                    'feat: signed send via /api/send',
                    'fix: 401 on unsigned test sends',
                ]),
                body: 'Closes #' + randInt(1, 99) + ' — tested locally with DevPulse.',
                state: 'open',
                locked: false,
                draft: false,
                html_url: `https://github.com/M-Zakawat/devpulse-demo/pull/${num}`,
                user: author,
                head: { ref: 'feature/' + hex(4), label: author.login + ':feature-branch', sha: hex(40) },
                base: { ref: 'main', label: 'M-Zakawat:main', sha: hex(40) },
                created_at: ts(7200),
                updated_at: ts(300),
                additions: randInt(10, 400),
                deletions: randInt(0, 80),
                changed_files: randInt(1, 9),
            },
            repository: githubRepo(),
            sender: githubUser(),
        };
    },

    issues: () => {
        const num = randInt(1, 150);
        return {
            action: pick(['opened', 'closed', 'reopened']),
            issue: {
                id: randInt(100000000, 999999999),
                number: num,
                title: pick([
                    'bug: 401 on replay after secret change',
                    'feat request: slack alert channel',
                    'chaos delay breaks socket reconnect',
                ]),
                body: 'Steps to reproduce:\n1. Set secret\n2. Send unsigned POST\n3. Observe 401',
                state: pick(['open', 'closed']),
                labels: [{ name: pick(['bug', 'enhancement', 'sprint-6']), color: hex(6) }],
                user: githubUser(),
                html_url: `https://github.com/M-Zakawat/devpulse-demo/issues/${num}`,
                created_at: ts(3600),
                updated_at: ts(60),
            },
            repository: githubRepo(),
            sender: githubUser(),
        };
    },

    star: () => {
        const repo = githubRepo();
        repo.stargazers_count += 1;
        return {
            action: 'created',
            starred_at: ts(30),
            repository: repo,
            sender: githubUser(),
        };
    },

    fork: () => ({
        forkee: {
            ...githubRepo(),
            name: 'devpulse-demo',
            full_name: username() + '/devpulse-demo',
            fork: true,
            created_at: ts(20),
        },
        repository: githubRepo(),
        sender: githubUser(),
    }),

    ping: () => ({
        zen: 'Keep it logically awesome.',
        hook_id: randInt(10000000, 99999999),
        hook: {
            type: 'Repository',
            id: randInt(10000000, 99999999),
            active: true,
            events: ['push', 'pull_request', 'issues'],
            config: { content_type: 'json', url: 'https://your-ngrok.ngrok-free.app/hooks/hook-xxxx' },
        },
        repository: githubRepo(),
        sender: githubUser(),
    }),
};

// ---------- STRIPE templates (real Stripe event envelope) ----------
const stripeEnvelope = (type, dataObject) => ({
    id: 'evt_' + hex(24),
    object: 'event',
    api_version: '2024-06-20',
    created: stripeTs(),
    data: { object: dataObject },
    livemode: false,
    pending_webhooks: 1,
    request: { id: 'req_' + hex(14), idempotency_key: null },
    type,
});

const STRIPE = {
    'payment_intent.succeeded': () =>
        stripeEnvelope('payment_intent.succeeded', {
            id: 'pi_' + hex(24),
            object: 'payment_intent',
            amount: randInt(1000, 89900),
            currency: 'usd',
            status: 'succeeded',
            customer: 'cus_' + hex(14),
            payment_method: 'pm_card_visa',
            receipt_email: email(username()),
            metadata: { order_id: 'ORD-' + randInt(1000, 9999) },
            created: stripeTs(),
        }),

    'invoice.payment_failed': () =>
        stripeEnvelope('invoice.payment_failed', {
            id: 'in_' + hex(24),
            object: 'invoice',
            amount_due: randInt(900, 9900),
            amount_paid: 0,
            currency: 'usd',
            status: 'open',
            attempt_count: randInt(1, 4),
            next_payment_attempt: stripeTs() + 86400,
            customer: 'cus_' + hex(14),
            subscription: 'sub_' + hex(14),
            created: stripeTs(),
        }),

    'customer.subscription.updated': () =>
        stripeEnvelope('customer.subscription.updated', {
            id: 'sub_' + hex(24),
            object: 'subscription',
            status: pick(['active', 'past_due', 'canceled']),
            current_period_start: stripeTs(),
            current_period_end: stripeTs() + 2592000,
            customer: 'cus_' + hex(14),
            plan: {
                id: 'price_' + hex(14),
                object: 'plan',
                amount: randInt(500, 9900),
                currency: 'usd',
                interval: pick(['month', 'year']),
            },
            created: stripeTs(),
        }),

    'checkout.session.completed': () =>
        stripeEnvelope('checkout.session.completed', {
            id: 'cs_test_' + hex(24),
            object: 'checkout.session',
            mode: 'payment',
            payment_status: 'paid',
            amount_total: randInt(1000, 89900),
            currency: 'usd',
            customer: 'cus_' + hex(14),
            customer_email: email(username()),
            payment_intent: 'pi_' + hex(24),
            created: stripeTs(),
        }),
};

// ---------- SHOPIFY templates (real Shopify webhook body) ----------
const SHOPIFY = {
    'orders/create': () => ({
        id: randInt(4000000000000, 5999999999999),
        admin_graphql_api_id: 'gid://shopify/Order/' + randInt(4000000000000, 5999999999999),
        email: email(username()),
        created_at: ts(120),
        updated_at: ts(30),
        total_price: (randInt(2000, 50000) / 100).toFixed(2),
        subtotal_price: (randInt(1500, 40000) / 100).toFixed(2),
        financial_status: 'paid',
        fulfillment_status: null,
        currency: 'USD',
        test: true,
        line_items: Array.from({ length: randInt(1, 3) }, (_, i) => ({
            id: randInt(100000000, 999999999),
            title: pick(['Neon Hoodie', 'Dev Tee', 'Mech Keyboard', 'Rubber Duck Pro']),
            quantity: randInt(1, 3),
            price: (randInt(500, 9900) / 100).toFixed(2),
            sku: 'DP-' + hex(6).toUpperCase(),
        })),
        customer: {
            id: randInt(100000000, 999999999),
            first_name: username(),
            email: email(username()),
        },
        shipping_address: {
            first_name: username(),
            city: pick(['Faisalabad', 'Lahore', 'Karachi', 'Berlin']),
            country_code: 'PK',
            zip: String(randInt(10000, 99999)),
        },
    }),

    'products/create': () => ({
        id: randInt(6000000000000, 7999999999999),
        admin_graphql_api_id: 'gid://shopify/Product/' + randInt(6000000000000, 7999999999999),
        title: pick(['DevPulse Sticker Pack', 'Terminal Mug', 'HMAC Hoodie']),
        body_html: '<p>Limited edition for webhook warriors.</p>',
        vendor: 'DevPulse Store',
        product_type: 'Merch',
        status: 'active',
        created_at: ts(60),
        updated_at: ts(60),
        tags: 'devpulse, merch',
        variants: [
            {
                id: randInt(3000000000000, 4999999999999),
                price: (randInt(500, 9900) / 100).toFixed(2),
                sku: 'DP-' + hex(6).toUpperCase(),
                inventory_quantity: randInt(5, 200),
            },
        ],
    }),

    'carts/update': () => ({
        id: randInt(2000000000000, 3999999999999),
        token: hex(32),
        updated_at: ts(10),
        created_at: ts(600),
        currency: 'USD',
        line_items: [
            {
                id: randInt(100000000, 999999999),
                title: 'Neon Hoodie',
                quantity: randInt(1, 5),
                price: (randInt(2000, 9900) / 100).toFixed(2),
            },
        ],
    }),

    // Real Shopify app/uninstalled ka body khali hota hai — ye detail
    // viva me batao to extra points milenge 😄
    'app/uninstalled': () => ({}),
};

// ---------- registry ----------
const REGISTRY = {
    github: GITHUB,
    stripe: STRIPE,
    shopify: SHOPIFY,
};

// Available events list — frontend dropdown isi se sync kar sakta hai
router.get('/events', (req, res) => {
    res.json({
        success: true,
        providers: Object.fromEntries(
            Object.entries(REGISTRY).map(([p, evts]) => [p, Object.keys(evts)])
        ),
    });
});

// MAIN route — POST /api/payload/generate  { provider, event }
router.post('/generate', (req, res) => {
    const provider = (req.body?.provider || 'github').toLowerCase();
    const event = req.body?.event || req.body?.eventType || '';

    const providerEvents = REGISTRY[provider];
    if (!providerEvents) {
        return res.status(400).json({
            success: false,
            error: `Unknown provider: ${provider} (available: ${Object.keys(REGISTRY).join(', ')})`,
        });
    }

    const generator = providerEvents[event];
    if (!generator) {
        return res.status(400).json({
            success: false,
            error: `Unknown event: ${event} for ${provider} (available: ${Object.keys(providerEvents).join(', ')})`,
        });
    }

    const payload = generator();
    res.json({
        success: true,
        provider,
        event,
        payload, // frontend ise data.payload se uthata hai
    });
});

module.exports = router;