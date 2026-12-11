// ============================================================
// DevPulse - WebhookLog Model
// Har webhook ka "X-Ray snapshot" - 24hr baad khud delete (TTL)
// ============================================================
const mongoose = require('mongoose');

const webhookLogSchema = new mongoose.Schema({
    // Kis endpoint ka log hai
    endpoint: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Endpoint',
    },
    slug: {
        type: String,
        required: true,
        index: true, // tez search ke liye
    },
    // Request ki poori details
    method: { type: String, default: 'GET' },
    path: { type: String, default: '/' },
    headers: { type: mongoose.Schema.Types.Mixed, default: {} },
    query: { type: mongoose.Schema.Types.Mixed, default: {} },
    body: { type: mongoose.Schema.Types.Mixed, default: {} },
    // Response jo humne wapas bheja
    statusCode: { type: Number, default: 200 },
    chaosApplied: { type: Boolean, default: false },
    // Sprint 6: signature verification ka result
    // sigValid: true/false, null = open mode (endpoint pe secret hi nahi)
    sigValid: { type: Boolean, default: null },
    // verified | no-secret-set | missing-signature-header | raw-body-missing | signature-mismatch
    sigReason: { type: String, default: '' },
    // TTL INDEX: 86400 sec = 24 ghante baad Mongo khud delete karega
    forward: { type: mongoose.Schema.Types.Mixed },
    createdAt: {
        type: Date,
        default: Date.now,
        expires: 86400,
    },
});

module.exports = mongoose.model('WebhookLog', webhookLogSchema);