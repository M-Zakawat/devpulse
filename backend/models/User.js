/**
 * ============================================================
 *  models/User.js — Sprint 11: User model (Auth/Login)
 *  FYP: Muhammad Zakawat + Muhammad Usman | GCU Faisalabad
 *
 *  GATEWAY MODEL ka pehla kadam: ab DevPulse ke USERS hain —
 *  user LOGIN karega, phir APNE endpoints banayega, aur DevPulse
 *  uski deliveries uske APNE destination server pe forward karega.
 *
 *  SECURITY (viva GOLD):
 *  - Password ka HASH store hota hai (bcryptjs, 10 salt rounds) —
 *    plain password KABHI DB me nahi jata
 *  - toJSON override: passwordHash API response me KABHI nahi jata,
 *    chahe koi bhi route user doc ko res.json kar de
 * ============================================================
 */
const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
    {
        name: { type: String, default: '', trim: true },
        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true, // Ali@Gmail.com aur ali@gmail.com ek hi user
            trim: true,
        },
        passwordHash: { type: String, required: true },
    },
    { timestamps: true } // createdAt / updatedAt free me — doctor/viva me kaam aata hai
);

// toJSON override — password hash response se hamesha bahar
userSchema.methods.toJSON = function () {
    const obj = this.toObject();
    delete obj.passwordHash;
    delete obj.__v;
    return obj;
};

// mongoose.models.User || — hot-reload pe OverwriteModelError na aaye
module.exports = mongoose.models.User || mongoose.model('User', userSchema);