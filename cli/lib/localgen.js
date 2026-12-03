/**
 * localgen.js — offline fallback payload generator
 *
 * Backend engine (/api/payload/generate) available na ho to CLI khud
 * payload banata hai — demo/viva kabhi deadlock me na fase.
 * Shape backend payload.js wale REAL event shapes se match karta hai
 * (repository/sender/commits/sha40, evt_ envelope, shopify empty body).
 * Note: backend engine zyada rich hai; ye sirf network-fail ka backup hai.
 */
const crypto = require('crypto');

const rnd = (n = 9) => Math.floor(1 + Math.random() * 10 ** n);
const sha40 = () => crypto.randomBytes(20).toString('hex');

const PROVIDERS = {
    github: ['push', 'pull_request', 'issues', 'star', 'fork', 'ping'],
    stripe: ['payment_intent.succeeded', 'invoice.paid', 'customer.created'],
    shopify: ['orders/create', 'products/create', 'app/uninstalled'],
};

function repo() {
    return {
        id: rnd(),
        node_id: 'R_' + crypto.randomBytes(9).toString('hex'),
        name: 'devpulse-demo',
        full_name: 'M-Zakawat/devpulse-demo',
        private: false,
        html_url: 'https://github.com/M-Zakawat/devpulse-demo',
        default_branch: 'main',
    };
}

function user(login = 'M-Zakawat') {
    return {
        login,
        id: rnd(),
        node_id: 'U_' + crypto.randomBytes(9).toString('hex'),
        type: 'User',
        html_url: `https://github.com/${login}`,
    };
}

function commit(msg) {
    const sha = sha40();
    return {
        id: sha,
        sha,
        message: msg,
        timestamp: new Date().toISOString(),
        author: { name: 'Muhammad Zakawat', email: 'dev@devpulse.local', username: 'M-Zakawat' },
        committer: { name: 'Muhammad Zakawat', email: 'dev@devpulse.local', username: 'M-Zakawat' },
        added: [],
        modified: ['README.md'],
        removed: [],
    };
}

function github(event) {
    const r = repo();
    const s = user();
    switch (event) {
        case 'push': {
            const after = sha40();
            const commits = [commit('feat: chaos engine tuning via CLI'), commit('docs: sprint 7 notes')];
            return {
                ref: 'refs/heads/main',
                before: sha40(),
                after,
                repository: r,
                pusher: { name: 'Muhammad Zakawat', email: 'dev@devpulse.local' },
                sender: s,
                created: false,
                deleted: false,
                forced: false,
                commits,
                head_commit: commits[commits.length - 1],
            };
        }
        case 'pull_request': {
            const n = rnd(3);
            return {
                action: 'opened',
                number: n,
                pull_request: {
                    id: rnd(),
                    number: n,
                    title: 'feat: CLI v1 integration',
                    state: 'open',
                    draft: false,
                    html_url: `https://github.com/M-Zakawat/devpulse-demo/pull/${n}`,
                    user: s,
                    head: { ref: 'cli-v1', sha: sha40() },
                    base: { ref: 'main', sha: sha40() },
                },
                repository: r,
                sender: s,
            };
        }
        case 'issues': {
            const n = rnd(3);
            return {
                action: 'opened',
                number: n,
                issue: {
                    id: rnd(),
                    number: n,
                    title: 'CLI send 401 on stale secret',
                    state: 'open',
                    user: s,
                    labels: [{ name: 'bug' }, { name: 'cli' }],
                    html_url: `https://github.com/M-Zakawat/devpulse-demo/issues/${n}`,
                },
                repository: r,
                sender: s,
            };
        }
        case 'star':
            return {
                action: 'started',
                starred_at: new Date().toISOString(),
                repository: Object.assign(r, { stargazers_count: rnd(3) }),
                sender: s,
            };
        case 'fork':
            return { forkee: Object.assign(repo(), { fork: true }), repository: r, sender: s };
        case 'ping':
            return {
                zen: 'Keep the webhook flowing.',
                hook_id: rnd(),
                hook: { type: 'repository', active: true },
                repository: r,
                sender: s,
            };
        default:
            return { action: event, repository: r, sender: s };
    }
}

function stripe(event) {
    const now = Math.floor(Date.now() / 1000);
    const envelope = {
        id: 'evt_' + crypto.randomBytes(12).toString('hex'),
        object: 'event',
        api_version: '2024-06-20',
        created: now,
        livemode: false,
        type: event,
        pending_webhooks: 1,
        request: { id: 'req_' + crypto.randomBytes(8).toString('hex'), idempotency_key: null },
        data: { object: {} },
    };
    if (event === 'payment_intent.succeeded') {
        envelope.data.object = {
            object: 'payment_intent',
            id: 'pi_' + crypto.randomBytes(12).toString('hex'),
            amount: 2500,
            currency: 'usd',
            status: 'succeeded',
            created: now,
        };
    } else if (event === 'invoice.paid') {
        envelope.data.object = {
            object: 'invoice',
            id: 'in_' + crypto.randomBytes(12).toString('hex'),
            total: 2500,
            currency: 'usd',
            status: 'paid',
            created: now,
        };
    } else if (event === 'customer.created') {
        envelope.data.object = {
            object: 'customer',
            id: 'cus_' + crypto.randomBytes(10).toString('hex'),
            email: 'dev@devpulse.local',
            created: now,
        };
    }
    return envelope;
}

function shopify(event) {
    switch (event) {
        case 'orders/create':
            return {
                id: rnd(),
                total_price: '49.00',
                currency: 'USD',
                financial_status: 'paid',
                fulfillment_status: null,
                created_at: new Date().toISOString(),
                customer: { first_name: 'Ali', last_name: 'Raza', email: 'ali@example.com' },
                line_items: [
                    { id: rnd(), title: 'DevPulse Sticker Pack', quantity: 2, price: '24.50' },
                ],
            };
        case 'products/create':
            return {
                id: rnd(),
                title: 'DevPulse Hoodie',
                status: 'active',
                product_type: 'Apparel',
                created_at: new Date().toISOString(),
                variants: [{ id: rnd(), price: '39.00', inventory_quantity: 100 }],
            };
        case 'app/uninstalled':
            return {}; // Shopify asal me EMPTY body bhejta hai — real behavior
        default:
            return { event, shop_url: 'devpulse-demo.myshopify.com' };
    }
}

function localPayload(provider, event) {
    if (provider === 'github') return github(event);
    if (provider === 'stripe') return stripe(event);
    if (provider === 'shopify') return shopify(event);
    return {
        provider,
        event,
        generated_at: new Date().toISOString(),
        note: 'unknown provider — generic envelope',
    };
}

module.exports = { localPayload, PROVIDERS };