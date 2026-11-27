// frontend/src/Analytics.jsx — v2.1 (Sprint 6.5 — Navy Neon "Senior Designer" Edition)
// Modern analytics dashboard: KPI cards + glowing 12h traffic bars + success
// rate gauge + status donut + status breakdown + SIG verification panel + method split.
// Sab kuch SIRF logs se compute hota hai (koi naya backend endpoint nahi chahiye).
// Koi naya npm package nahi — sab pure SVG + Tailwind.
// v2.1 fix: setState-in-effect warning remove (React 19 lint clean) + safe first-load state
// Data source: GET /api/endpoints/:slug/logs (wahi jo dashboard bhi use karta hai)
// Props: { slug } — App.jsx me <Analytics slug={activeSlug} /> waisa hi chalega.

import { useState, useEffect, useCallback } from 'react';

const API = 'http://localhost:5000';
const CARD = 'rounded-xl border border-[#1d3260] bg-[#0a142b]/90 shadow-[0_0_24px_rgba(37,99,235,0.08)]';
const HOURS = 12;

const METHOD_HEX = {
    GET: '#38bdf8',
    POST: '#34d399',
    PUT: '#fbbf24',
    PATCH: '#a78bfa',
    DELETE: '#f87171',
};

const pickArray = (data) => {
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.endpoints)) return data.endpoints;
    if (Array.isArray(data?.data)) return data.data;
    if (Array.isArray(data?.logs)) return data.logs;
    if (Array.isArray(data?.result)) return data.result;
    return [];
};

// ── Hourly bucket helper — pichhle 12 ghante ka data ──
const hourly = (logs, filterFn) => {
    const now = Date.now();
    const arr = new Array(HOURS).fill(0);
    (logs || []).forEach((l) => {
        if (filterFn && !filterFn(l)) return;
        const t = new Date(l.createdAt).getTime();
        if (isNaN(t)) return;
        const hrsAgo = Math.floor((now - t) / 3600000);
        if (hrsAgo >= 0 && hrsAgo < HOURS) arr[HOURS - 1 - hrsAgo]++;
    });
    return arr;
};

const hourLabels = () => {
    const now = Date.now();
    const arr = [];
    for (let i = HOURS - 1; i >= 0; i--) {
        const d = new Date(now - i * 3600000);
        arr.push(`${String(d.getHours()).padStart(2, '0')}:00`);
    }
    return arr;
};

// ── Sparkline — KPI cards ke andar chhoti line ──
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

// ── GlowBars — 12h traffic, neon glowing bars (reference dashboard style) ──
const GlowBars = ({ data, labels }) => {
    const W = 620, H = 210, base = 172;
    const max = Math.max(...data, 1);
    const slot = W / data.length;
    const barW = slot * 0.5;
    const maxH = base - 24;
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: '210px' }}>
            <defs>
                <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#7dd3fc" />
                    <stop offset="100%" stopColor="#1d4ed8" />
                </linearGradient>
                <filter id="barGlow" x="-50%" y="-50%" width="200%" height="200%">
                    <feGaussianBlur stdDeviation="4" result="blur" />
                    <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                    </feMerge>
                </filter>
            </defs>
            {[1 / 3, 2 / 3].map((f) => (
                <line key={f} x1="0" x2={W} y1={base * f} y2={base * f} stroke="#16294f" strokeWidth="1" />
            ))}
            <line x1="0" x2={W} y1={base} y2={base} stroke="#1d3260" strokeWidth="1" />
            <g filter="url(#barGlow)">
                {data.map((v, i) => {
                    const x = i * slot + (slot - barW) / 2;
                    if (v === 0) {
                        return <rect key={i} x={x} y={base - 2} width={barW} height="2" rx="1" fill="#12244a" />;
                    }
                    const h = Math.max((v / max) * maxH, 4);
                    return (
                        <rect key={i} x={x} y={base - h} width={barW} height={h} rx="4" fill="url(#barGrad)" opacity="0.95">
                            <title>{`${labels[i]} — ${v} requests`}</title>
                        </rect>
                    );
                })}
            </g>
            {data.map((v, i) =>
                v > 0 ? (
                    <text
                        key={`v${i}`}
                        x={i * slot + slot / 2}
                        y={base - Math.max((v / max) * maxH, 4) - 7}
                        textAnchor="middle"
                        fill="#e0f2fe"
                        fontSize="11"
                        fontWeight="bold"
                    >
                        {v}
                    </text>
                ) : null
            )}
            {labels.map((lb, i) => (
                <text key={`l${i}`} x={i * slot + slot / 2} y={H - 10} textAnchor="middle" fill="#64748b" fontSize="10">
                    {lb}
                </text>
            ))}
        </svg>
    );
};

// ── Gauge — success rate ka radial semicircle (reference wala meter) ──
const Gauge = ({ rate }) => {
    const color = rate >= 80 ? '#34d399' : rate >= 40 ? '#fbbf24' : '#f87171';
    return (
        <svg viewBox="0 0 120 70" className="w-full max-w-[240px]">
            <path d="M 10 62 A 50 50 0 0 1 110 62" fill="none" stroke="#12244a" strokeWidth="12" strokeLinecap="round" />
            <path
                d="M 10 62 A 50 50 0 0 1 110 62"
                fill="none"
                stroke={color}
                strokeWidth="12"
                strokeLinecap="round"
                pathLength="100"
                strokeDasharray={`${rate} 100`}
                style={{ filter: `drop-shadow(0 0 6px ${color})`, transition: 'stroke-dasharray 0.6s ease' }}
            />
            <text x="60" y="48" textAnchor="middle" fill="#e2e8f0" fontSize="17" fontWeight="bold">{rate}%</text>
            <text x="60" y="64" textAnchor="middle" fill="#64748b" fontSize="7" letterSpacing="1">SUCCESS RATE</text>
        </svg>
    );
};

// ── Donut — status split with % legend ──
const Donut = ({ parts }) => {
    const total = parts.reduce((a, p) => a + p.value, 0);
    const r = 38;
    const C = 2 * Math.PI * r;
    let offset = 0;
    return (
        <div className="flex items-center gap-4">
            <svg viewBox="0 0 100 100" className="w-28 h-28 shrink-0">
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
            <div className="space-y-1.5">
                {parts.map((p) => (
                    <div key={p.label} className="flex items-center gap-2 text-xs">
                        <span className="w-2.5 h-2.5 rounded-sm" style={{ background: p.color }} />
                        <span className="text-slate-400">{p.label}</span>
                        <span className="text-slate-200 font-bold">{p.value}</span>
                        {total > 0 && <span className="text-slate-500">({Math.round((p.value / total) * 100)}%)</span>}
                    </div>
                ))}
            </div>
        </div>
    );
};

// ── HBar — horizontal breakdown bar (status codes / methods) ──
const HBar = ({ label, count, pct, color }) => (
    <div className="flex items-center gap-3">
        <span className="w-16 text-xs font-mono text-slate-300 shrink-0">{label}</span>
        <div className="flex-1 h-2.5 bg-[#050b1a] rounded-full overflow-hidden border border-[#16294f]">
            <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${pct}%`, background: color, boxShadow: `0 0 10px ${color}` }}
            />
        </div>
        <span className="w-20 text-right text-xs text-slate-400 shrink-0">{count} · {pct}%</span>
    </div>
);

// ── KPI card ──
const KpiCard = ({ icon, label, value, chip, chipClass, buckets, stroke }) => (
    <div className={`${CARD} p-4`}>
        <div className="text-[11px] text-slate-400">{icon} {label}</div>
        <div className="mt-1 flex items-end justify-between gap-2">
            <span className="text-3xl font-bold text-white">{value}</span>
            <Sparkline data={buckets} stroke={stroke} />
        </div>
        <span className={`mt-2 inline-block text-[10px] font-bold px-2 py-0.5 rounded ${chipClass}`}>{chip}</span>
    </div>
);

export default function Analytics({ slug }) {
    const [logs, setLogs] = useState([]);
    const [loaded, setLoaded] = useState(false); // pehli dafa data aa gaya?
    const [lastUpdated, setLastUpdated] = useState('');
    const [auto, setAuto] = useState(true); // har 10 second auto refresh

    // NOTE: sab setState calls await ke BAAD hote hain — sync-in-effect lint warning nahi aayegi
    const load = useCallback(async () => {
        if (!slug) return;
        try {
            const res = await fetch(`${API}/api/endpoints/${slug}/logs`);
            const data = await res.json();
            setLogs(pickArray(data));
            setLoaded(true);
            setLastUpdated(new Date().toLocaleTimeString());
        } catch (err) {
            console.error('❌ Analytics load fail:', err.message);
            setLoaded(true);
        }
    }, [slug]);

    // Endpoint badla ya pehli load — data lao
    useEffect(() => {
        load();
    }, [load]);

    // Auto refresh — 10 second ka pulse
    useEffect(() => {
        if (!auto) return;
        const t = setInterval(load, 10000);
        return () => clearInterval(t);
    }, [auto, load]);

    // ── Computed stats (logs se, live) ──
    const total = logs.length;
    const okCount = logs.filter((l) => l.statusCode >= 200 && l.statusCode < 300).length;
    const warn4 = logs.filter((l) => l.statusCode >= 400 && l.statusCode < 500).length;
    const err5 = logs.filter((l) => l.statusCode >= 500).length;
    const errCount = warn4 + err5;
    const chaosCount = logs.filter((l) => l.chaosApplied === true).length;
    const sigOk = logs.filter((l) => l.sigValid === true).length;
    const sigFail = logs.filter((l) => l.sigValid === false).length;
    const sigOpen = Math.max(total - sigOk - sigFail, 0);
    const rate = total ? Math.round((okCount / total) * 100) : 0;

    const traffic = hourly(logs);
    const okTraffic = hourly(logs, (l) => l.statusCode >= 200 && l.statusCode < 300);
    const errTraffic = hourly(logs, (l) => l.statusCode >= 400);
    const chaosTraffic = hourly(logs, (l) => l.chaosApplied === true);
    const labels = hourLabels();

    // Status code breakdown — top 6
    const statusMap = {};
    logs.forEach((l) => {
        statusMap[l.statusCode] = (statusMap[l.statusCode] || 0) + 1;
    });
    const statusRows = Object.entries(statusMap)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6);

    // Method split
    const methodMap = {};
    logs.forEach((l) => {
        methodMap[l.method] = (methodMap[l.method] || 0) + 1;
    });
    const methodRows = Object.entries(methodMap).sort((a, b) => b[1] - a[1]);

    // ── Guards ──
    if (!slug) {
        return (
            <div className={`${CARD} p-8 text-center text-sm text-slate-500`}>
                👈 Pehle Dashboard se koi endpoint select karo
            </div>
        );
    }

    if (!loaded && total === 0) {
        return (
            <div className={`${CARD} p-10 text-center`}>
                <p className="text-sm text-slate-400 animate-pulse">⏳ Logs load ho rahe hain...</p>
            </div>
        );
    }

    if (total === 0) {
        return (
            <div className={`${CARD} p-10 text-center`}>
                <div className="text-4xl mb-3">🛰️</div>
                <p className="text-sm text-slate-400">Is endpoint pe abhi koi traffic nahi</p>
                <p className="text-xs text-slate-600 mt-1">
                    Dashboard → Smart Payload se fire karo, ya GitHub se delivery aane do — phir yahan charts khud jagmagayein ge
                </p>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {/* ═══ Header ═══ */}
            <div className={`${CARD} p-4 flex items-center justify-between flex-wrap gap-3`}>
                <div>
                    <h2 className="text-lg font-bold text-white flex items-center gap-2 flex-wrap">
                        <span className="text-sky-400 drop-shadow-[0_0_8px_rgba(56,189,248,0.8)]">📊</span>
                        Analytics
                        <span className="text-[10px] font-mono font-normal px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/40">
                            /hooks/{slug}
                        </span>
                    </h2>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                        Endpoint ka poora pulse — traffic, status codes, chaos aur HMAC signatures
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    {lastUpdated && <span className="text-[10px] text-slate-500">Updated {lastUpdated}</span>}
                    <button
                        onClick={() => setAuto(!auto)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${auto
                                ? 'bg-sky-500/20 text-sky-300 border-sky-500/50 shadow-[0_0_14px_rgba(56,189,248,0.25)]'
                                : 'bg-[#0d1a36] text-slate-400 border-[#1d3260]'
                            }`}
                    >
                        {auto ? '⚡ Auto 10s' : '💤 Auto Off'}
                    </button>
                    <button
                        onClick={load}
                        className="bg-[#0d1a36] hover:bg-[#12244a] border border-[#1d3260] px-3 py-1.5 rounded-lg text-xs text-slate-200 flex items-center gap-1.5"
                    >
                        <span className="inline-block">⟳</span> Refresh
                    </button>
                </div>
            </div>

            {/* ═══ KPI cards ═══ */}
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
                <KpiCard
                    icon="📨" label="Total Requests" value={total}
                    chip={`${traffic.reduce((a, b) => a + b, 0)} in last 12h`}
                    chipClass="bg-sky-500/15 text-sky-400"
                    buckets={traffic} stroke="#38bdf8"
                />
                <KpiCard
                    icon="✅" label="Successful (2xx)" value={okCount}
                    chip={`${rate}% success rate`}
                    chipClass="bg-emerald-500/15 text-emerald-400"
                    buckets={okTraffic} stroke="#34d399"
                />
                <KpiCard
                    icon="❌" label="Errors (4xx/5xx)" value={errCount}
                    chip={total ? `${Math.round((errCount / total) * 100)}% of traffic` : '—'}
                    chipClass="bg-red-500/15 text-red-400"
                    buckets={errTraffic} stroke="#f87171"
                />
                <KpiCard
                    icon="🌪️" label="Chaos Hits" value={chaosCount}
                    chip={chaosCount > 0 ? 'chaos engine intercepted' : 'chaos off raha'}
                    chipClass="bg-amber-500/15 text-amber-400"
                    buckets={chaosTraffic} stroke="#fbbf24"
                />
            </div>

            {/* ═══ Traffic + Success gauge ═══ */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                <div className={`${CARD} p-4 lg:col-span-2`}>
                    <h3 className="text-sm font-semibold text-white mb-2">📈 Traffic — last 12 hours</h3>
                    <GlowBars data={traffic} labels={labels} />
                </div>
                <div className={`${CARD} p-4 flex flex-col`}>
                    <h3 className="text-sm font-semibold text-white mb-2">🎯 Success Rate</h3>
                    <div className="flex-1 flex items-center justify-center">
                        <Gauge rate={rate} />
                    </div>
                    <div className="text-center text-xs text-slate-500">
                        {okCount} of {total} requests 2xx me land hue
                    </div>
                </div>
            </div>

            {/* ═══ Status breakdown + Donut ═══ */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                <div className={`${CARD} p-4 lg:col-span-2`}>
                    <h3 className="text-sm font-semibold text-white mb-3">🧮 Status Code Breakdown</h3>
                    <div className="space-y-2.5">
                        {statusRows.map(([code, count]) => (
                            <HBar
                                key={code}
                                label={code}
                                count={count}
                                pct={Math.round((count / total) * 100)}
                                color={
                                    code >= 500 ? '#f87171'
                                        : code >= 400 ? '#fbbf24'
                                            : code >= 300 ? '#38bdf8'
                                                : '#34d399'
                                }
                            />
                        ))}
                    </div>
                </div>
                <div className={`${CARD} p-4`}>
                    <h3 className="text-sm font-semibold text-white mb-3">🍩 Status Split</h3>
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

            {/* ═══ SIG verification + Method split ═══ */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className={`${CARD} p-4`}>
                    <h3 className="text-sm font-semibold text-white mb-3">🔒 Signature Verification — Sprint 6</h3>
                    <div className="h-3 rounded-full overflow-hidden flex bg-[#050b1a] border border-[#16294f]">
                        {sigOk > 0 && (
                            <div style={{ width: `${(sigOk / total) * 100}%`, background: '#34d399', boxShadow: '0 0 8px #34d399' }} />
                        )}
                        {sigFail > 0 && (
                            <div style={{ width: `${(sigFail / total) * 100}%`, background: '#f87171', boxShadow: '0 0 8px #f87171' }} />
                        )}
                        {sigOpen > 0 && (
                            <div style={{ width: `${(sigOpen / total) * 100}%`, background: '#38bdf8', boxShadow: '0 0 8px #38bdf8' }} />
                        )}
                    </div>
                    <div className="mt-3 space-y-1.5 text-xs">
                        <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-sm" style={{ background: '#34d399' }} />
                            <span className="text-slate-400">SIG Verified (HMAC pass)</span>
                            <span className="text-slate-200 font-bold ml-auto">{sigOk}</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-sm" style={{ background: '#f87171' }} />
                            <span className="text-slate-400">SIG Failed (reject / mismatch)</span>
                            <span className="text-slate-200 font-bold ml-auto">{sigFail}</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-sm" style={{ background: '#38bdf8' }} />
                            <span className="text-slate-400">Open mode (no secret set)</span>
                            <span className="text-slate-200 font-bold ml-auto">{sigOpen}</span>
                        </div>
                    </div>
                </div>

                <div className={`${CARD} p-4`}>
                    <h3 className="text-sm font-semibold text-white mb-3">🧾 Method Split</h3>
                    <div className="space-y-2.5">
                        {methodRows.map(([m, count]) => (
                            <HBar
                                key={m}
                                label={m}
                                count={count}
                                pct={Math.round((count / total) * 100)}
                                color={METHOD_HEX[m] || '#94a3b8'}
                            />
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}