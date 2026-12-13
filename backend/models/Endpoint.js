// ============================================================
// DevPulse - Endpoint Model (chaos + secret ke saath)
// ============================================================
const mongoose = require('mongoose');

const endpointSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: [true, 'Endpoint ka naam zaroori hai'],
            trim: true,
        },
        slug: {
            type: String,
            required: true,
            unique: true, // koi duplicate URL nahi
        },
        description: {
            type: String,
            default: '',
        },
        responseMode: { type: String, enum: ['default', 'custom'], default: 'default' },
        responseStatus: { type: Number, default: 200 },
        responseBody: { type: String, default: '' },
        responseDelay: { type: Number, default: 0 },
        destinationUrl: { type: String, default: '' },
        ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        // Sprint 6: webhook secret - GitHub isi se payload ko
        // HMAC-SHA256 me sign karta hai (X-Hub-Signature-256 header)
        // Khali '' = open mode (verification skip)
        secret: {
            type: String,
            default: '',
        },
        // Chaos testing settings
        chaos: {
            enabled: { type: Boolean, default: false },
            delayMs: { type: Number, default: 0 },        // kitna delay (ms)
            forcedStatus: { type: Number, default: null }, // 500/502/504/429
        },
    },
    { timestamps: true }
);


module.exports = mongoose.model('Endpoint', endpointSchema);