/**
 * config.js — ~/.devpulse-cli.json
 *
 * Store karta hai:
 *  - apiBase   : backend ka base URL (init command set karta hai)
 *  - routeCache: probe() jo working route path mila usko cache kar leta hai
 *                (agla run seedha cached path pe jata hai, probing skip)
 */
const fs = require('fs');
const path = require('path');
const os = require('os');

const FILE = path.join(os.homedir(), '.devpulse-cli.json');

function load() {
    try {
        return JSON.parse(fs.readFileSync(FILE, 'utf8'));
    } catch {
        return {};
    }
}

function save(patch) {
    const cfg = Object.assign(load(), patch);
    fs.writeFileSync(FILE, JSON.stringify(cfg, null, 2));
    return cfg;
}

module.exports = { load, save, FILE };