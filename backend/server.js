// ============================================================
// DevPulse - Backend Server (server.js) — v10 SPRINT 11b (TENANT ISOLATION)
// Sprint 11b naya: tenantOwn middleware — har user sirf APNE endpoints
//                 (list filter + create stamp + slug guard 404)
// Sprint 11 intact: /api/auth (register/login/me) + requireAuth JWT guards
// Sprint 10 intact: /api/destination + /hooks forwarder (GATEWAY MODEL —
//                   accepted delivery user ke APNE server pe HMAC-signed forward)
// Sprint 9 intact: CORS_ORIGIN env + trust proxy (deploy-ready)
// Sprint 8 intact: /api/replay + /api/rules + /hooks responseRules wrapper
// Pichhle fixes intact: app-before-init fix (mounts Routes section me),
// raw body capture (HMAC), socket.io rooms, MONGO_URI dual naming.
// Order: Env -> Imports -> App -> Middleware -> Routes -> Socket.io -> DB+Listen
// ============================================================

// ---------- 1) ENV LOAD (sab se pehle, Node 22 built-in) ----------
try {
    process.loadEnvFile(); // backend/.env khud load kar leta hai
    console.log('✅ .env load ho gayi');
} catch (e) {
    console.log('ℹ️ .env file nahi mili - default values use ho rahi hain');
}

// ---------- 2) IMPORTS ----------
const express = require('express');
const cors = require('cors');
const http = require('http');
const mongoose = require('mongoose');
const { Server } = require('socket.io');

// Routes ke requires (sirf require yahan — app.use routes section me)
const endpointRoutes = require('./routes/endpoints');
const webhookRoutes = require('./routes/webhook');
const analyticsRoutes = require('./routes/analytics');
const generateRoutes = require('./routes/generate');
const sendRoutes = require('./routes/send');       // Sprint 6: signed test sender
const payloadRoutes = require('./routes/payload'); // Smart payload engine
const replayRoutes = require('./routes/replay');   // Sprint 8: 1-click replay (signed re-delivery)
const rulesRoutes = require('./routes/rules');     // Sprint 8: Response Rules CRUD
const destinationRoutes = require('./routes/destination'); // Sprint 10: destination URL set/get
const authRoutes = require('./routes/auth');               // Sprint 11: register/login/me
const { requireAuth } = require('./middleware/auth');      // Sprint 11: JWT Bearer guard
const { tenantOwn } = require('./middleware/tenant');      // Sprint 11b: ownership (har user apne endpoints)
const { responseRules } = require('./middleware/responseRules'); // Sprint 8: webhook response wrapper
const { forwarder } = require('./middleware/forwarder'); // Sprint 10: forwarding engine (gateway model)

// ---------- 3) APP BANAO (iske baad hi koi app.use!) ----------
const app = express(); // <-- app YAHAN paida hota hai

// ---------- 4) MIDDLEWARE ----------
// Sprint 9: CORS ab env se — CORS_ORIGIN=https://devpulse.vercel.app
// (comma se multiple origins: "https://a.vercel.app,https://b.vercel.app")
// '*' fallback = dev ke liye open. Production me specific origin = best practice.
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';
const corsOrigins = CORS_ORIGIN.includes(',')
    ? CORS_ORIGIN.split(',').map((s) => s.trim())
    : CORS_ORIGIN;

app.use(cors({ origin: corsOrigins }));

// Sprint 9: Render / reverse-proxy ke peeche chalte waqt sahi client IP
// (req.ip proxy ke IP ki jagah real client dega — logs/analytics ke liye)
app.set('trust proxy', 1);

// Sprint 6: raw body capture - HMAC signature RAW bytes pe banta hai,
// parsed/re-stringified JSON pe nahi (key order badal jata hai).
// verify callback parsing se pehle buffer pakar leta hai.
app.use(express.json({
    verify: (req, res, buf) => {
        req.rawBody = buf;
    },
}));

// ---------- 5) ROUTES (app banne ke baad) ----------
// Health check - browser me http://localhost:5000 kholo to ye dikhega
app.get('/', (req, res) => {
    res.json({ status: 'ok', message: '⚡ DevPulse API chal rahi hai!' });
});

// Sprint 11: AUTH — register/login sab ke liye OPEN, baqi user assets
// login ke BAAD hi (JWT Bearer token zaroori). Order ka rule: guard PEHLE,
// route BAAD me (Express upar se neeche chalta hai).
app.use('/api/auth', authRoutes);            // Sprint 11: register/login/me (OPEN)
app.use('/api/endpoints', requireAuth);      // Sprint 11: endpoint CRUD/logs/chaos protected
app.use('/api/endpoints', tenantOwn);        // Sprint 11b: list filter + create stamp + slug guard
app.use('/api/destination', requireAuth);    // Sprint 11: forwarding settings protected
app.use('/api/destination', tenantOwn);      // Sprint 11b: dusre ka slug touch nahi (404)
app.use('/api/rules', requireAuth);          // Sprint 11: response rules protected
app.use('/api/rules', tenantOwn);            // Sprint 11b: dusre ka slug touch nahi (404)
app.use('/api/replay', requireAuth);         // Sprint 11: replay protected

app.use('/api/endpoints', endpointRoutes);   // endpoint CRUD + logs + chaos + secret
app.use('/api/analytics', analyticsRoutes);  // analytics ka data (open — demo views ke liye)
app.use('/api/generate', generateRoutes);    // purana generate route (pehle se tha)
app.use('/api/send', sendRoutes);            // Sprint 6: signed send (secret server pe)
app.use('/api/payload', payloadRoutes);      // Smart payload engine (new)
app.use('/api/replay', replayRoutes);        // Sprint 8: 1-click replay (logId ya payload)
app.use('/api/rules', rulesRoutes);          // Sprint 8: Response Rules CRUD
app.use('/api/destination', destinationRoutes); // Sprint 10: destination URL set/clear
app.use('/hooks', responseRules);            // Sprint 8: rules wrapper — webhookRoutes se PEHLE (response intercept)
app.use('/hooks', forwarder);                // Sprint 10: gateway forwarder — webhookRoutes se PEHLE (accepted delivery destination pe)
app.use('/hooks', webhookRoutes);            // webhook receiver (sab methods)

// ---------- 6) SOCKET.IO SETUP ----------
const server = http.createServer(app);

const io = new Server(server, {
    cors: {
        origin: corsOrigins, // Sprint 9: CORS_ORIGIN env se (frontend ka origin)
        methods: ['GET', 'POST'],
    },
});

// io ko app pe set karo - controllers me req.app.get('socketio') se milega
app.set('socketio', io);

io.on('connection', (socket) => {
    console.log('🔌 Client connected:', socket.id);

    // Frontend specific endpoint ka room join karta hai
    socket.on('join-room', (slug) => {
        socket.join(slug);
        console.log(`👋 Socket ${socket.id} joined room: ${slug}`);
    });

    // Endpoint switch karte waqt purana room chhodo
    socket.on('leave-room', (slug) => {
        if (slug) {
            socket.leave(slug);
            console.log(`🚪 Socket ${socket.id} left room: ${slug}`);
        }
    });

    socket.on('disconnect', () => {
        console.log('❌ Client disconnected:', socket.id);
    });
});

// ---------- 7) DB CONNECT + SERVER START ----------
const PORT = process.env.PORT || 5000;
// Dono common naam check karo: MONGO_URI ya MONGODB_URI (jo .env me ho)
const MONGO_URI =
    process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/devpulse';

mongoose
    .connect(MONGO_URI)
    .then(() => {
        console.log('✅ Database connected successfully');
        server.listen(PORT, () => {
            console.log(`🔥 DevPulse backend chal gaya: port ${PORT} (deployed ya local — PORT env se aata hai)`);
        });
    })
    .catch((err) => {
        console.error('❌ MongoDB connect nahi hua:', err.message);
        process.exit(1);
    });