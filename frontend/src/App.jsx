// frontend/src / App.jsx — v10(Sprint 8 — Navy Neon Dashboard)
// Dashboard + Chaos + Live Logs + Analytics + Smart Payload + HMAC Secret & SIG badges
// v9: Analytics padding + Total chip fix · v9.1: Test GET + Test POST (signed) + autofill fix
// v10 NAYA (Sprint 8):
//   1. 🎭 Response Rules panel — custom status/body/delay (2xx success path pe; 401/chaos untouched)
//   2. ↻ Replay button (X-Ray me) — selected log ka payload wapas signed re-delivery se bhejo
//   3. ➡ Destination forwarding (Sprint 10) — delivery user ke APNE server pe (gateway model)
// Signed send: SmartPayload.jsx handle karta hai (backend /api/send se)
// Golden ordering: States → Refs → Functions → Effects → UI

import { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import ReactJson from '@microlink/react-json-view';
import Analytics from './Analytics';
import SmartPayload from './SmartPayload';

// Sprint 9: API base env se aata hai (Vercel pe VITE_API_URL set hota hai)
// fallback localhost:5000 — local dev bilkul untouched
const API = import.meta.env?.VITE_API_URL || 'http://localhost:5000';

// ── UI helpers (component ke bahar — har render pe dubara na banein) ──
const METHOD_CLASS = {
  GET: 'bg-sky-500/15 text-sky-400',
  POST: 'bg-emerald-500/15 text-emerald-400',
  PUT: 'bg-amber-500/15 text-amber-400',
  PATCH: 'bg-purple-500/15 text-purple-400',
  DELETE: 'bg-red-500/15 text-red-400',
};

const statusColor = (code) => {
  if (code >= 200 && code < 300) return 'bg-emerald-500/15 text-emerald-400';
  if (code >= 300 && code < 400) return 'bg-sky-500/15 text-sky-400';
  if (code >= 400 && code < 500) return 'bg-amber-500/15 text-amber-400';
  return 'bg-red-500/15 text-red-400';
};

const CHAOS_STATUSES = [200, 204, 400, 401, 403, 404, 429, 500, 502, 503, 504];

// Navy theme ka card — har jagah same look
const CARD = 'rounded-xl border border-[#1d3260] bg-[#0a142b]/90 shadow-[0_0_24px_rgba(37,99,235,0.08)]';

// ── Response parse helpers (backend ki har shape handle karte hain) ──
const pickArray = (data) => {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.endpoints)) return data.endpoints;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data?.logs)) return data.logs;
  if (Array.isArray(data?.result)) return data.result;
  return [];
};

const pickOne = (data) => data?.endpoint || data?.data || data?.result || data || null;

// ── Dashboard chart helpers + chhote SVG components (koi extra npm package nahi) ──
const BUCKETS = 12; // pichhle 12 minute ka pulse

const bucketize = (logs, filterFn) => {
  const now = Date.now();
  const arr = new Array(BUCKETS).fill(0);
  (logs || []).forEach((l) => {
    if (filterFn && !filterFn(l)) return;
    const t = new Date(l.createdAt).getTime();
    if (isNaN(t)) return;
    const minsAgo = Math.floor((now - t) / 60000);
    if (minsAgo >= 0 && minsAgo < BUCKETS) arr[BUCKETS - 1 - minsAgo]++;
  });
  return arr;
};

const Sparkline = ({ data, stroke = '#38bdf8' }) => {
  const w = 90, h = 28;
  const max = Math.max(...data, 1);
  const pts = data
    .map((v, i) => `${(i / Math.max(data.length - 1, 1)) * w},${h - (v / max) * (h - 4) - 2}`)
    .join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-[90px] h-7 shrink-0">
      <polyline points={pts} fill="none" stroke={stroke} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
};

const AreaChart = ({ data }) => {
  const w = 300, h = 90;
  const max = Math.max(...data, 1);
  const pts = data
    .map((v, i) => `${(i / Math.max(data.length - 1, 1)) * w},${h - (v / max) * (h - 10) - 5}`)
    .join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-[90px]" preserveAspectRatio="none">
      <defs>
        <linearGradient id="pulse" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1="0" x2={w} y1={h * f} y2={h * f} stroke="#1d3260" strokeWidth="1" />
      ))}
      <polygon points={`0,${h} ${pts} ${w},${h}`} fill="url(#pulse)" />
      <polyline points={pts} fill="none" stroke="#38bdf8" strokeWidth="2" />
    </svg>
  );
};

const Donut = ({ parts }) => {
  // parts: [{ label, value, color }] — status split ke liye
  const total = parts.reduce((a, p) => a + p.value, 0);
  const r = 38;
  const C = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 100 100" className="w-24 h-24 shrink-0">
        <circle cx="50" cy="50" r={r} fill="none" stroke="#12244a" strokeWidth="12" />
        {total > 0 &&
          parts.map((p) => {
            const len = (p.value / total) * C;
            const el = (
              <circle
                key={p.label}
                cx="50" cy="50" r={r} fill="none"
                stroke={p.color} strokeWidth="12"
                strokeDasharray={`${len} ${C - len}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 50 50)"
              />
            );
            offset += len;
            return el;
          })}
        <text x="50" y="54" textAnchor="middle" fill="#e2e8f0" fontSize="14" fontWeight="bold">{total}</text>
      </svg>
      <div className="space-y-1">
        {parts.map((p) => (
          <div key={p.label} className="flex items-center gap-2 text-xs">
            <span className="w-2.5 h-2.5 rounded-sm" style={{ background: p.color }} />
            <span className="text-slate-400">{p.label}</span>
            <span className="text-slate-200 font-bold">{p.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

const StatCard = ({ label, value, chip, chipClass, buckets, stroke }) => (
  <div className={`${CARD} p-4`}>
    <div className="text-[11px] text-slate-400">{label}</div>
    <div className="mt-1 flex items-end justify-between gap-2">
      <span className="text-2xl font-bold text-white">{value}</span>
      <Sparkline data={buckets} stroke={stroke} />
    </div>
    <span className={`mt-2 inline-block text-[10px] font-bold px-2 py-0.5 rounded ${chipClass}`}>{chip}</span>
  </div>
);

const RailBtn = ({ icon, title, active, onClick }) => (
  <button
    onClick={onClick}
    title={title}
    className={`w-10 h-10 rounded-lg text-lg flex items-center justify-center transition ${active
      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/50 shadow-[0_0_14px_rgba(56,189,248,0.25)]'
      : 'text-slate-500 hover:text-slate-200 border border-transparent hover:bg-[#0d1a36]'
      }`}
  >
    {icon}
  </button>
);

export default function App() {
  // ═══ 1) STATES ═══
  const [view, setView] = useState('dashboard');
  const [endpoints, setEndpoints] = useState([]);
  const [activeSlug, setActiveSlug] = useState('');
  const [newName, setNewName] = useState('');
  const [logs, setLogs] = useState([]);
  const [selectedLog, setSelectedLog] = useState(null);
  const [connected, setConnected] = useState(false);
  const [copied, setCopied] = useState(false);
  const [chaosEnabled, setChaosEnabled] = useState(false);
  const [chaosDelay, setChaosDelay] = useState(2000);
  const [chaosStatus, setChaosStatus] = useState(500);
  const [chaosMsg, setChaosMsg] = useState('');
  const [testMsg, setTestMsg] = useState(''); // Test GET/POST ke result messages
  // Sprint 6: secret states — savedSecret = backend pe jo hai, secretInput = editing buffer
  const [secretInput, setSecretInput] = useState('');
  const [savedSecret, setSavedSecret] = useState('');
  const [secretMsg, setSecretMsg] = useState('');
  // Sprint 10: Destination forwarding (gateway model — user ke apne server pe)
  const [destUrl, setDestUrl] = useState('');
  const [destMsg, setDestMsg] = useState('');
  // Sprint 8: Response Rules + Replay states
  const [rulesMode, setRulesMode] = useState('default'); // 'default' | 'custom'
  const [rulesStatus, setRulesStatus] = useState(200);
  const [rulesBody, setRulesBody] = useState('');
  const [rulesDelay, setRulesDelay] = useState(0);
  const [rulesMsg, setRulesMsg] = useState('');
  const [replayMsg, setReplayMsg] = useState('');

  // ═══ 2) REFS ═══
  const socketRef = useRef(null);
  const activeSlugRef = useRef('');
  const prevSlugRef = useRef('');

  // ═══ 3) FUNCTIONS ═══

  // Sare endpoints lao — jo shape backend bheje, sab handle
  const loadEndpoints = async () => {
    try {
      const res = await fetch(`${API}/api/endpoints`);
      const data = await res.json();
      const arr = pickArray(data);
      setEndpoints(arr);
      return arr;
    } catch (err) {
      console.error('❌ Endpoints load fail:', err.message);
      return [];
    }
  };

  // Logs lao — selected endpoint ke
  const loadLogs = async (slug) => {
    if (!slug) return;
    try {
      const res = await fetch(`${API}/api/endpoints/${slug}/logs`);
      const data = await res.json();
      setLogs(pickArray(data));
    } catch (err) {
      console.error('❌ Logs load fail:', err.message);
    }
  };

  // Endpoint select — purane room se jao, naye me shamil ho jao
  const selectEndpoint = (slug, ep) => {
    if (!slug) return;
    if (slug === activeSlugRef.current) {
      loadLogs(slug); // same endpoint — bas logs refresh
      return;
    }
    if (prevSlugRef.current && socketRef.current) {
      socketRef.current.emit('leave-room', prevSlugRef.current);
    }
    if (socketRef.current) socketRef.current.emit('join-room', slug);
    prevSlugRef.current = slug;
    activeSlugRef.current = slug;
    setActiveSlug(slug);
    setSelectedLog(null);
    loadLogs(slug);
    // Sprint 6: secret panel ko endpoint ke saved secret se sync karo
    setSecretInput(ep?.secret || '');
    setSavedSecret(ep?.secret || '');
    setSecretMsg('');
    // Chaos panel ko endpoint ke saved config se sync karo (nested + flat dono)
    if (ep) {
      const ch = ep.chaos || ep.chaosConfig || {};
      setChaosEnabled(Boolean(ch.enabled));
      setChaosDelay(ch.delayMs ?? ch.delay ?? 2000);
      setChaosStatus(ch.forcedStatus ?? ch.errorStatus ?? 500);
    }
    // Sprint 8: Response Rules panel sync + Replay msg clear
    setRulesMode(ep?.responseMode === 'custom' ? 'custom' : 'default');
    setRulesStatus(ep?.responseStatus ?? 200);
    setRulesBody(ep?.responseBody ?? '');
    setRulesDelay(ep?.responseDelay ?? 0);
    setRulesMsg('');
    setReplayMsg('');
    // Sprint 10: Destination panel sync (optimistic, phir API se confirm)
    setDestUrl(ep?.destinationUrl || '');
    setDestMsg('');
    fetch(`${API}/api/destination/${encodeURIComponent(slug)}`)
      .then((r) => r.json())
      .then((d) => {
        if (d && d.ok !== false && typeof d.destinationUrl === 'string') setDestUrl(d.destinationUrl);
      })
      .catch(() => {
        /* route na mile to optimistic value hi rahegi */
      });
  };

  // Naya endpoint banao
  const createEndpoint = async () => {
    const name = newName.trim();
    if (!name) {
      alert('Pehle endpoint ka naam likho 😄 (e.g. Payment Service)');
      return;
    }
    try {
      const res = await fetch(`${API}/api/endpoints`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        alert(data?.error || 'Endpoint ban nahi saka — backend terminal check karo');
        return;
      }
      setNewName('');
      await loadEndpoints();
      const ep = pickOne(data);
      if (ep?.slug) selectEndpoint(ep.slug, ep);
    } catch (err) {
      console.error('❌ Create fail:', err.message);
      alert('Backend tak request nahi pohanchi — server chal raha hai?');
    }
  };

  // URL copy
  const copyUrl = async () => {
    if (!activeSlug) return;
    try {
      await navigator.clipboard.writeText(`${API}/hooks/${activeSlug}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (err) {
      console.error('❌ Copy fail:', err.message);
    }
  };

  // Test GET — khud ek GET fire karo, log socket se aayegi
  const testGet = async () => {
    if (!activeSlug) return;
    try {
      await fetch(`${API}/hooks/${activeSlug}`);
    } catch (err) {
      console.error('❌ Test GET fail:', err.message);
    }
  };

  // Sprint 6.5: Test POST (signed) — /api/send ke through, backend endpoint ke
  // secret se HMAC sign kar ke bhejta hai (SmartPayload wala flow, ek click me)
  const testPostSigned = async () => {
    if (!activeSlug) return;
    try {
      const demoPayload = {
        source: 'devpulse-dashboard',
        event: 'manual.signed_test',
        timestamp: new Date().toISOString(),
        message: 'Signed test — HMAC enforced, secret browser se nahi gaya',
      };
      const res = await fetch(`${API}/api/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: activeSlug, payload: demoPayload }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setTestMsg(res.status === 404 ? '⚠️ /api/send route nahi mila (404) — server.js me mount line check karo' : `⚠️ Send fail: ${data?.error || res.status}`);
      } else {
        const s = data.status;
        const sigTxt = data.signed ? '🔒 signed' : '🔓 open mode';
        if (s >= 200 && s < 300) setTestMsg(`✅ Signed POST delivered — Status ${s} (${sigTxt}) — logs me SIG OK dekho`);
        else if (s === 401) setTestMsg('🔒 Status 401 — SIG REJECTED (secret mismatch)');
        else if (s === 500) setTestMsg('💥 Status 500 — Chaos hit! (SIG pass ho chuka tha)');
        else setTestMsg(`📨 Status ${s} — ${sigTxt}`);
      }
      setTimeout(() => setTestMsg(''), 5000);
    } catch (err) {
      console.error('❌ Signed test fail:', err.message);
      setTestMsg('❌ Backend tak request nahi pohanchi — server chal raha hai?');
      setTimeout(() => setTestMsg(''), 4000);
    }
  };

  // Chaos apply — PUT request (flat + nested dono namings bhejte hain)
  const applyChaos = async () => {
    if (!activeSlug) return;
    const delayMs = Number(chaosDelay) || 0;
    const status = Number(chaosStatus) || 500;
    try {
      const res = await fetch(`${API}/api/endpoints/${activeSlug}/chaos`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: chaosEnabled,
          delayMs,
          status,
          forcedStatus: status,
          delay: delayMs,
          errorStatus: status,
          chaos: { enabled: chaosEnabled, delayMs, forcedStatus: status },
          chaosConfig: { enabled: chaosEnabled, delay: delayMs, errorStatus: status },
        }),
      });
      if (res.ok) {
        setChaosMsg(
          chaosEnabled
            ? `🌪️ Chaos applied: ${delayMs}ms delay + ${status} force status`
            : '✅ Chaos OFF — sab normal'
        );
        setTimeout(() => setChaosMsg(''), 4000);
        loadEndpoints(); // sidebar refresh — saved config wapis sync
      } else {
        setChaosMsg('⚠️ Chaos apply fail — backend check karo');
        setTimeout(() => setChaosMsg(''), 4000);
      }
    } catch (err) {
      console.error('❌ Chaos fail:', err.message);
    }
  };

  const applySecret = async () => {
    if (!activeSlug) return;
    const secret = secretInput.trim();
    try {
      const res = await fetch(`${API}/api/endpoints/${activeSlug}/secret`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setSecretMsg(data?.error || 'Secret save fail — backend check karo');
        setTimeout(() => setSecretMsg(''), 4000);
        return;
      }
      setSavedSecret(secret); // backend ab isi state pe hai
      setSecretMsg(
        secret
          ? 'Secret set ho gaya — LOCKED mode ON. Ab signature na mile ya galat ho to request 401 pe reject hogi'
          : 'Secret clear — endpoint ab OPEN mode me hai (koi verification nahi)'
      );
      setTimeout(() => setSecretMsg(''), 5000);
      loadEndpoints(); // sidebar ke endpoint objects bhi fresh karo
    } catch (err) {
      console.error('❌ Secret save fail:', err.message);
      setSecretMsg('Backend tak request nahi pohanchi — server chal raha hai?');
      setTimeout(() => setSecretMsg(''), 4000);
    }
  };

  // Sprint 10: Destination forwarding set/clear — PUT /api/destination/:slug
  const applyDest = async (value) => {
    if (!activeSlug) return;
    const url = (value === undefined ? destUrl : value).trim();
    if (url && !/^https?:\/\//i.test(url)) {
      setDestMsg('⚠️ URL http:// ya https:// se shuru hona chahiye');
      setTimeout(() => setDestMsg(''), 4000);
      return;
    }
    try {
      const res = await fetch(`${API}/api/destination/${activeSlug}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ destinationUrl: url }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok !== false) {
        setDestUrl(data?.destinationUrl ?? url);
        setDestMsg(
          url
            ? `✅ Forwarding ON — ab accepted deliveries ${url} pe jayengi (log pe ➡ FWD badge dekho)`
            : '✅ Forwarding OFF — delivery sirf DevPulse sandbox pe rahegi'
        );
      } else {
        setDestMsg(`⚠️ ${data?.error || `Destination save fail (${res.status}) — /api/destination mount check karo`}`);
      }
      setTimeout(() => setDestMsg(''), 5000);
    } catch (err) {
      console.error('❌ Destination fail:', err.message);
      setDestMsg('❌ Backend tak request nahi pohanchi — server chal raha hai?');
      setTimeout(() => setDestMsg(''), 4000);
    }
  };

  // Sprint 8: Response Rules save — PUT /api/rules/:slug
  const applyRules = async () => {
    if (!activeSlug) return;
    const st = Number(rulesStatus) || 200;
    const dl = Number(rulesDelay) || 0;
    if (rulesMode === 'custom' && (st < 100 || st > 599)) {
      setRulesMsg('⚠️ Status code 100–599 ke beech hona chahiye (e.g. 201, 429, 503)');
      setTimeout(() => setRulesMsg(''), 4000);
      return;
    }
    try {
      const res = await fetch(`${API}/api/rules/${activeSlug}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          responseMode: rulesMode,
          responseStatus: st,
          responseBody: rulesBody,
          responseDelay: dl,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok !== false) {
        setRulesMsg(
          rulesMode === 'custom'
            ? `✅ Rules saved — ab 2xx response: ${st} (${dl}ms delay) + custom body`
            : '✅ Default mode — webhook apna natural response bhejega'
        );
      } else {
        setRulesMsg(`⚠️ ${data?.error || `Rules save fail (${res.status}) — /api/rules mount check karo`}`);
      }
      setTimeout(() => setRulesMsg(''), 5000);
    } catch (err) {
      console.error('❌ Rules save fail:', err.message);
      setRulesMsg('❌ Backend tak request nahi pohanchi — server chal raha hai?');
      setTimeout(() => setRulesMsg(''), 4000);
    }
  };

  // Sprint 8: Replay — selected log ka payload wapas /api/replay se bhejo
  // (backend internal taur pe Sprint 6 wale /api/send signed path ko reuse karta hai)
  const replayLog = async (log) => {
    if (!log) return;
    const slug = log.slug || activeSlug;
    let payload = log.payload ?? log.requestBody ?? log.body ?? null;
    if (typeof payload === 'string') {
      try { payload = JSON.parse(payload); } catch { /* string hi rehne do */ }
    }
    if (payload === null && !log._id) {
      setReplayMsg('⚠️ Is log me payload ya _id nahi — replay nahi ho sakta');
      setTimeout(() => setReplayMsg(''), 4000);
      return;
    }
    setReplayMsg('↻ Replay bhej raha hun...');
    try {
      const res = await fetch(`${API}/api/replay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, payload, logId: log._id }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok !== false) {
        setReplayMsg(`✅ Replay delivered (${res.status}) — neeche naya log aa raha hoga 🎯`);
      } else if (res.status === 404 && !payload) {
        setReplayMsg('⚠️ Is log me stored payload nahi mila — replay sirf payload wali deliveries ka hota hai');
      } else if (res.status === 401) {
        setReplayMsg('🔒 Replay 401 — SIG REJECTED (secret mismatch)');
      } else if (res.status === 500) {
        setReplayMsg('💥 Replay 500 — Chaos hit (SIG OK tha, chaos ne tora)');
      } else {
        setReplayMsg(`⚠️ Replay status ${res.status} — ${data?.error || 'backend check karo'}`);
      }
      setTimeout(() => setReplayMsg(''), 5000);
    } catch (err) {
      console.error('❌ Replay fail:', err.message);
      setReplayMsg('❌ Backend tak request nahi pohanchi — server chal raha hai?');
      setTimeout(() => setReplayMsg(''), 4000);
    }
  };

  // ═══ 4) EFFECTS ═══

  // Socket — ek dafa connect, room filter ke sath live logs
  useEffect(() => {
    const socket = io(API);
    socketRef.current = socket;
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('new-webhook', (log) => {
      if (log.slug && log.slug !== activeSlugRef.current) return;
      setLogs((prev) => [log, ...prev]);
    });
    // Sprint 10: forward result aate hi usi log ko live patch karo (➡ badge)
    socket.on('log-forward', (upd) => {
      if (!upd || !upd.logId) return;
      setLogs((prev) => prev.map((l) => (l._id === upd.logId ? { ...l, forward: upd.forward } : l)));
    });
    return () => socket.disconnect();
  }, []);

  // Pehli load — endpoints lao, pehla auto-select karo
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const arr = await loadEndpoints();
      if (!cancelled && arr.length > 0 && !activeSlugRef.current) {
        selectEndpoint(arr[0].slug, arr[0]);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // ── Dashboard stats (logs se live compute — naya backend endpoint nahi chahiye) ──
  const total = logs.length;
  const okCount = logs.filter((l) => l.statusCode >= 200 && l.statusCode < 300).length;
  const warn4 = logs.filter((l) => l.statusCode >= 400 && l.statusCode < 500).length;
  const err5 = logs.filter((l) => l.statusCode >= 500).length;
  const errCount = warn4 + err5;
  const sigOkCount = logs.filter((l) => l.sigValid === true).length;
  const allBuckets = bucketize(logs);
  const okBuckets = bucketize(logs, (l) => l.statusCode >= 200 && l.statusCode < 300);
  const errBuckets = bucketize(logs, (l) => l.statusCode >= 400);
  const sigBuckets = bucketize(logs, (l) => l.sigValid === true);

  // ═══ 5) UI ═══
  return (
    <div className="min-h-screen bg-[#050b1a] text-slate-100 relative">
      {/* Upar halka neon glow — blueprint wala feel */}
      <div
        className="pointer-events-none fixed inset-0 z-0"
        style={{ background: 'radial-gradient(ellipse 60% 40% at 50% 0%, rgba(37,99,235,0.18), transparent 70%)' }}
      />

      {/* Header */}
      <header className="relative z-10 border-b border-[#16294f] bg-[#070f22]/85 backdrop-blur px-6 py-3 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold flex items-center gap-2">
            <span className="text-sky-400 drop-shadow-[0_0_8px_rgba(56,189,248,0.8)]">⚡</span> DevPulse
          </h1>
          <p className="text-[11px] text-slate-500">Webhook Mocking & Chaos Testing Engine</p>
        </div>
        <div className="flex items-center gap-4">
          <nav className="flex gap-1 bg-[#0d1a36] border border-[#1d3260] rounded-lg p-1">
            <button
              onClick={() => setView('dashboard')}
              className={`px-3 py-1.5 rounded-md text-sm transition ${view === 'dashboard'
                ? 'bg-sky-600/25 text-sky-300 border border-sky-500/40'
                : 'text-slate-400 hover:text-slate-100 border border-transparent'
                }`}
            >
              Dashboard
            </button>
            <button
              onClick={() => setView('analytics')}
              className={`px-3 py-1.5 rounded-md text-sm transition ${view === 'analytics'
                ? 'bg-sky-600/25 text-sky-300 border border-sky-500/40'
                : 'text-slate-400 hover:text-slate-100 border border-transparent'
                }`}
            >
              📊 Analytics
            </button>
          </nav>
          <div className="flex items-center gap-2">
            <span className={`w-2.5 h-2.5 rounded-full ${connected ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
            <span className="text-xs text-slate-400">{connected ? 'Live' : 'Offline'}</span>
          </div>
        </div>
      </header>

      {/* ═══ DASHBOARD VIEW ═══ */}
      {view === 'dashboard' && (
        <div className="relative z-10 flex h-[calc(100vh-57px)]">
          {/* Icon rail — template jaisa left strip */}
          <div className="w-14 shrink-0 border-r border-[#16294f] bg-[#070f22] flex flex-col items-center py-4 gap-2">
            <div className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-500/40 flex items-center justify-center text-lg shadow-[0_0_14px_rgba(56,189,248,0.3)]">
              ⚡
            </div>
            <div className="w-8 h-px bg-[#16294f] my-1" />
            <RailBtn active={view === 'dashboard'} onClick={() => setView('dashboard')} icon="🏠" title="Dashboard" />
            <RailBtn active={view === 'analytics'} onClick={() => setView('analytics')} icon="📊" title="Analytics" />
            <div className="mt-auto text-[9px] text-slate-600 font-mono">v10</div>
          </div>

          {/* Sidebar — endpoints */}
          <aside className="w-72 shrink-0 border-r border-[#16294f] bg-[#070f22] p-4 overflow-y-auto flex flex-col gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-300 mb-2">Endpoints</h2>
              <div className="flex gap-2">
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && createEndpoint()}
                  placeholder="e.g. Payment Service"
                  autoComplete="off"
                  className="flex-1 bg-[#050b1a] border border-[#1d3260] rounded-lg px-3 py-2 text-sm outline-none focus:border-sky-500 placeholder:text-slate-600"
                />
                <button
                  onClick={createEndpoint}
                  className="bg-sky-600 hover:bg-sky-500 text-white px-3 py-2 rounded-lg text-sm font-semibold shadow-[0_0_16px_rgba(56,189,248,0.25)]"
                >
                  + Create
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {endpoints.map((ep) => (
                <button
                  key={ep.slug}
                  onClick={() => selectEndpoint(ep.slug, ep)}
                  className={`text-left p-3 rounded-lg border transition ${ep.slug === activeSlug
                    ? 'border-sky-500 bg-sky-500/10 shadow-[0_0_16px_rgba(56,189,248,0.12)]'
                    : 'border-[#16294f] bg-[#0a142b] hover:border-[#2b4a8f]'
                    }`}
                >
                  <div className="text-sm font-medium flex items-center gap-2">
                    {ep.name}
                    {(ep.secret || '').trim() ? (
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300">LOCKED</span>
                    ) : (
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#12244a] text-slate-500">OPEN</span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">/{ep.slug}</div>
                </button>
              ))}
              {endpoints.length === 0 && (
                <p className="text-xs text-slate-600">Abhi koi endpoint nahi — pehla banao! 👆</p>
              )}
            </div>
          </aside>

          {/* Main area */}
          <main className="flex-1 overflow-y-auto p-5 space-y-4">
            {!activeSlug ? (
              <div className="h-full flex items-center justify-center text-slate-600 text-sm">
                👈 Sidebar se endpoint select karo ya naya banao
              </div>
            ) : (
              <>
                {/* URL bar */}
                <div className={`${CARD} p-4`}>
                  <div className="text-[11px] text-slate-500 mb-2">
                    Webhook URL — isko copy karke provider (GitHub/Stripe/Shopify) me paste karo
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 bg-[#050b1a] border border-[#16294f] rounded-lg px-3 py-2 text-sm font-mono text-sky-300 truncate">
                      {API}/hooks/{activeSlug}
                    </code>
                    <button
                      onClick={copyUrl}
                      className="bg-[#0d1a36] hover:bg-[#12244a] border border-[#1d3260] px-3 py-2 rounded-lg text-sm shrink-0"
                    >
                      {copied ? '✅ Copied' : '📋 Copy'}
                    </button>
                    <button
                      onClick={testGet}
                      className="bg-[#0d1a36] hover:bg-[#12244a] border border-[#1d3260] px-3 py-2 rounded-lg text-sm shrink-0"
                    >
                      🧪 Test GET
                    </button>
                    <button
                      onClick={testPostSigned}
                      className="bg-sky-600/25 hover:bg-sky-500/30 border border-sky-500/40 px-3 py-2 rounded-lg text-sm text-sky-200 shrink-0"
                    >
                      ⚡ Test POST (signed)
                    </button>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-2">
                    💡 Provider ko dena ho to ngrok wala public URL use karo: https://TERA-NGROK.ngrok-free.app/hooks/{activeSlug}
                  </div>
                  <div className="text-[10px] text-slate-600 mt-1">
                    ℹ️ Test GET = bina signature → LOCKED mode me 401 proof · Test POST = signed (/api/send) → SIG OK 200 (chaos ON ho to SIG OK + 500)
                    {testMsg && <div className="mt-2 text-xs text-sky-300">{testMsg}</div>}
                  </div>
                </div>

                {/* Sprint 6.5 — Live stat cards */}
                <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
                  <StatCard
                    label="Total Requests"
                    value={total}
                    chip="⚡ live via socket"
                    chipClass="bg-sky-500/15 text-sky-400"
                    buckets={allBuckets}
                    stroke="#38bdf8"
                  />
                  <StatCard
                    label="2xx Success"
                    value={okCount}
                    chip={total ? `${Math.round((okCount / total) * 100)}% of traffic` : '—'}
                    chipClass="bg-emerald-500/15 text-emerald-400"
                    buckets={okBuckets}
                    stroke="#34d399"
                  />
                  <StatCard
                    label="4xx / 5xx Errors"
                    value={errCount}
                    chip={total ? `${Math.round((errCount / total) * 100)}% of traffic` : '—'}
                    chipClass="bg-red-500/15 text-red-400"
                    buckets={errBuckets}
                    stroke="#f87171"
                  />
                  <StatCard
                    label="SIG Verified"
                    value={sigOkCount}
                    chip="🔒 HMAC passed"
                    chipClass="bg-sky-500/15 text-sky-300"
                    buckets={sigBuckets}
                    stroke="#7dd3fc"
                  />
                </div>

                {/* Charts row — Traffic Pulse + Status Split */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                  <div className={`${CARD} p-4 lg:col-span-2`}>
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="text-sm font-semibold text-white">📈 Traffic Pulse — last 12 min</h3>
                      <span className="text-[10px] text-slate-500 font-mono">/{activeSlug}</span>
                    </div>
                    <AreaChart data={allBuckets} />
                  </div>
                  <div className={`${CARD} p-4`}>
                    <h3 className="text-sm font-semibold text-white mb-2">🍩 Status Split</h3>
                    <Donut
                      parts={[
                        { label: '2xx OK', value: okCount, color: '#34d399' },
                        { label: '4xx Warn', value: warn4, color: '#fbbf24' },
                        { label: '5xx Err', value: err5, color: '#f87171' },
                        { label: 'Other', value: Math.max(total - okCount - errCount, 0), color: '#38bdf8' },
                      ]}
                    />
                  </div>
                </div>

                {/* Sprint 6 — Signature Verification (HMAC) */}
                <div className={`${CARD} p-4`}>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-semibold text-white">🔒 Signature Verification (HMAC)</h3>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${(savedSecret || '').trim()
                        ? 'bg-sky-500/15 text-sky-300 border border-sky-500/40'
                        : 'bg-[#12244a] text-slate-500 border border-[#1d3260]'
                        }`}
                    >
                      {(savedSecret || '').trim() ? 'LOCKED' : 'OPEN MODE'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="password"
                      value={secretInput}
                      onChange={(e) => setSecretInput(e.target.value)}
                      placeholder="webhook secret (e.g. devpulse-secret-123)"
                      autoComplete="new-password"
                      className="flex-1 min-w-[220px] bg-[#050b1a] border border-[#1d3260] rounded-lg px-3 py-2 text-sm font-mono outline-none focus:border-sky-500 placeholder:text-slate-600"
                    />
                    <button
                      onClick={applySecret}
                      className="bg-sky-600 hover:bg-sky-500 text-white font-bold px-4 py-2 rounded-lg text-sm shrink-0 shadow-[0_0_16px_rgba(56,189,248,0.3)]"
                    >
                      Save Secret
                    </button>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-2">
                    Yehi secret GitHub webhook settings ke Secret field me bhi daalna — dono match karein ge to delivery SIG OK hogi, warna 401 reject. Khali kar ke save karo to OPEN mode (koi verification nahi).
                  </div>
                  {secretMsg && <div className="mt-2 text-xs text-emerald-400">{secretMsg}</div>}
                </div>

                {/* Sprint 10: Destination forwarding panel (gateway model) */}
                <div className={`${CARD} p-4`}>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-sm font-semibold text-white">➡ Destination Server (Forwarding)</h3>
                    {destUrl && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300">FORWARDING ON</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      value={destUrl}
                      onChange={(e) => setDestUrl(e.target.value)}
                      placeholder="apne server ka URL (e.g. https://user-app.ngrok.app/webhooks)"
                      className="flex-1 min-w-[220px] bg-[#050b1a] border border-[#1d3260] rounded-lg px-3 py-2 text-sm font-mono outline-none focus:border-sky-500 placeholder:text-slate-600"
                    />
                    <button
                      onClick={() => applyDest()}
                      className="bg-cyan-600 hover:bg-cyan-500 text-white font-bold px-4 py-2 rounded-lg text-sm shrink-0 shadow-[0_0_16px_rgba(34,211,238,0.3)]"
                    >
                      Save
                    </button>
                    <button
                      onClick={() => {
                        setDestUrl('');
                        applyDest('');
                      }}
                      className="border border-[#1d3260] text-slate-400 hover:text-slate-200 px-3 py-2 rounded-lg text-xs shrink-0"
                    >
                      Off
                    </button>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-2">
                    Gateway model: DevPulse delivery RECEIVE kar ke AAPKE server pe HMAC-signed forward karta hai (10s timeout). Log pe ➡ FWD badge = destination ka result (handled ya nahi). Khali kar ke Save = forwarding off. Sirf 2xx accepted deliveries forward hoti hain — 401/chaos wali destination tak nahi jati.
                  </div>
                  {destMsg && <div className="mt-2 text-xs text-cyan-300">{destMsg}</div>}
                </div>

                {/* Chaos panel */}
                <div className={`${CARD} p-4`}>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-semibold text-white">🌪️ Chaos Engineering</h3>
                    <button
                      onClick={() => setChaosEnabled(!chaosEnabled)}
                      className={`px-3 py-1 rounded-full text-[11px] font-bold border transition ${chaosEnabled
                        ? 'bg-amber-500/20 text-amber-400 border-amber-600/50 shadow-[0_0_14px_rgba(251,191,36,0.2)]'
                        : 'bg-[#0d1a36] text-slate-400 border-[#1d3260]'
                        }`}
                    >
                      {chaosEnabled ? '🌪️ ON' : 'OFF'}
                    </button>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="text-xs text-slate-500">Delay (ms)</label>
                    <input
                      type="number"
                      value={chaosDelay}
                      onChange={(e) => setChaosDelay(e.target.value)}
                      className="w-24 bg-[#050b1a] border border-[#1d3260] rounded-lg px-2 py-1.5 text-sm outline-none focus:border-amber-500"
                    />
                    <label className="text-xs text-slate-500 ml-2">Force Status</label>
                    <select
                      value={chaosStatus}
                      onChange={(e) => setChaosStatus(e.target.value)}
                      className="bg-[#050b1a] border border-[#1d3260] rounded-lg px-2 py-1.5 text-sm outline-none focus:border-amber-500"
                    >
                      {CHAOS_STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                    <button
                      onClick={applyChaos}
                      className="ml-auto bg-amber-500 hover:bg-amber-400 text-black font-bold px-4 py-1.5 rounded-lg text-sm shadow-[0_0_14px_rgba(251,191,36,0.25)]"
                    >
                      ⚡ Apply
                    </button>
                  </div>
                  {chaosEnabled && (
                    <div className="mt-3 text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
                      ⚠️ Ab har incoming webhook pe {chaosDelay}ms delay lagega, uske baad {chaosStatus} status force hoga!
                    </div>
                  )}
                  {chaosMsg && <div className="mt-2 text-xs text-emerald-400">{chaosMsg}</div>}
                </div>

                {/* Sprint 8 — Response Rules panel */}
                <div className={`${CARD} p-4`}>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-semibold text-white">🎭 Response Rules</h3>
                    <div className="flex gap-1 bg-[#0d1a36] border border-[#1d3260] rounded-lg p-1">
                      {['default', 'custom'].map((m) => (
                        <button
                          key={m}
                          onClick={() => setRulesMode(m)}
                          className={`px-3 py-1 rounded-md text-[11px] font-bold transition ${rulesMode === m
                            ? 'bg-purple-500/25 text-purple-300 border border-purple-500/40'
                            : 'text-slate-400 hover:text-slate-100 border border-transparent'
                            }`}
                        >
                          {m === 'default' ? 'Default 200' : 'Custom'}
                        </button>
                      ))}
                    </div>
                  </div>
                  {rulesMode === 'custom' ? (
                    <>
                      <div className="flex items-center gap-2 flex-wrap">
                        <label className="text-xs text-slate-500">Status</label>
                        <input
                          type="number"
                          value={rulesStatus}
                          onChange={(e) => setRulesStatus(e.target.value)}
                          className="w-20 bg-[#050b1a] border border-[#1d3260] rounded-lg px-2 py-1.5 text-sm outline-none focus:border-purple-500"
                        />
                        <label className="text-xs text-slate-500 ml-2">Delay (ms)</label>
                        <input
                          type="number"
                          value={rulesDelay}
                          onChange={(e) => setRulesDelay(e.target.value)}
                          className="w-20 bg-[#050b1a] border border-[#1d3260] rounded-lg px-2 py-1.5 text-sm outline-none focus:border-purple-500"
                        />
                        <button
                          onClick={applyRules}
                          className="ml-auto bg-purple-600 hover:bg-purple-500 text-white font-bold px-4 py-1.5 rounded-lg text-sm shadow-[0_0_14px_rgba(168,85,247,0.25)]"
                        >
                          ⚡ Save Rules
                        </button>
                      </div>
                      <textarea
                        value={rulesBody}
                        onChange={(e) => setRulesBody(e.target.value)}
                        rows={3}
                        placeholder='Response body — JSON ya plain text, e.g. {"accepted": true, "queued": 42}'
                        className="mt-2 w-full bg-[#050b1a] border border-[#1d3260] rounded-lg px-3 py-2 text-sm font-mono outline-none focus:border-purple-500 placeholder:text-slate-600 resize-y"
                      />
                      <div className="mt-2 text-[10px] text-slate-500">
                        💡 Webhook ke 2xx SUCCESS response ko ye custom status/body/delay milta hai. SIG-fail (401) aur chaos (non-2xx) untouched rehte hain — teeno features ek sath safe compose hote hain.
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-slate-500">
                      Webhook apna natural response bhej raha hai (handler ka default). Custom mode me status + body + delay tune karo — third-party API behavior simulate karo (e.g. 429 rate-limit, slow 201).
                    </div>
                  )}
                  {rulesMsg && <div className="mt-2 text-xs text-emerald-400">{rulesMsg}</div>}
                </div>

                {/* Sprint 5 — Smart Payload (ab SIGNED send ke sath) */}
                <SmartPayload slug={activeSlug} />

                {/* Live logs */}
                <div className={`${CARD} p-4`}>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-semibold text-white">⚡ Webhook Logs ({logs.length})</h3>
                    <button
                      onClick={() => { setLogs([]); setSelectedLog(null); }}
                      className="text-xs text-slate-500 hover:text-slate-300"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="space-y-2">
                    {logs.map((log) => (
                      <button
                        key={log._id}
                        onClick={() => setSelectedLog(log)}
                        className="w-full flex items-center gap-3 bg-[#050b1a] border border-[#16294f] hover:border-sky-600/60 rounded-lg px-3 py-2 text-left transition"
                      >
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${METHOD_CLASS[log.method] || 'bg-[#12244a] text-slate-300'}`}>
                          {log.method}
                        </span>
                        <span className="font-mono text-xs text-slate-400 flex-1 truncate">/hooks/{log.slug}</span>
                        {log.chaosApplied && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-400">CHAOS</span>
                        )}
                        {log.sigValid === false && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-red-500/15 text-red-400">SIG FAIL</span>
                        )}
                        {log.sigValid === true && log.sigReason === 'verified' && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400">SIG OK</span>
                        )}
                        {log.forward && (
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded ${log.forward.ok ? 'bg-cyan-500/15 text-cyan-300' : 'bg-red-500/15 text-red-400'
                              }`}
                          >
                            ➡ {log.forward.ok ? `FWD ${log.forward.status}` : 'FWD FAIL'}
                          </span>
                        )}
                        <span className={`text-xs font-bold px-2 py-0.5 rounded ${statusColor(log.statusCode)}`}>
                          {log.statusCode}
                        </span>
                        <span className="text-[10px] text-slate-600 shrink-0">
                          {new Date(log.createdAt).toLocaleTimeString()}
                        </span>
                      </button>
                    ))}
                    {logs.length === 0 && (
                      <p className="text-xs text-slate-600 py-4 text-center">
                        Abhi koi traffic nahi — Smart Payload se webhook fire karo 🚀
                      </p>
                    )}
                  </div>
                </div>

                {/* X-Ray */}
                {selectedLog && (
                  <div className={`${CARD} p-4`}>
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-sm font-semibold text-white">🔍 X-Ray View — Full Payload</h3>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => replayLog(selectedLog)}
                          className="bg-sky-600/25 hover:bg-sky-500/30 border border-sky-500/40 px-3 py-1 rounded-md text-xs text-sky-200 font-bold"
                        >
                          ↻ Replay
                        </button>
                        <button
                          onClick={() => setSelectedLog(null)}
                          className="text-xs text-slate-500 hover:text-slate-300"
                        >
                          ✕ Close
                        </button>
                      </div>
                    </div>
                    {replayMsg && <div className="mb-2 text-xs text-sky-300">{replayMsg}</div>}
                    <div className="bg-[#050b1a] border border-[#16294f] rounded-lg p-3 max-h-80 overflow-auto">
                      <ReactJson src={selectedLog} theme="monokai" collapsed={1} displayDataTypes={false} />
                    </div>
                  </div>
                )}
              </>
            )}
          </main>
        </div>
      )}

      {/* ═══ ANALYTICS VIEW ═══ */}
      {view === 'analytics' && (
        <main className="relative z-10 h-[calc(100vh-57px)] overflow-y-auto p-5">
          <Analytics slug={activeSlug} />
        </main>
      )}
    </div>
  );
}