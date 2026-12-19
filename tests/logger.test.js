'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createLogger, MAX_BYTES } = require('../src/engine/logger');

const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'veggix-log-')), 'logs');
const log = createLogger(dir);

log.info('pokrenuto');
log.error(new Error('puklo'));
const text = fs.readFileSync(log.file, 'utf8');
assert.match(text, /\[INFO\] pokrenuto/);
assert.match(text, /\[ERROR\] Error: puklo/);

// Rotacija: kad fajl pređe limit, stari ide u .1
fs.writeFileSync(log.file, 'x'.repeat(MAX_BYTES + 1));
log.info('posle rotacije');
assert.ok(fs.existsSync(log.file + '.1'));
assert.match(fs.readFileSync(log.file, 'utf8'), /posle rotacije/);

// Logger ne sme da baci grešku ni kad folder ne može da se napravi
// (putanja ispod običnog fajla daje ENOTDIR)
const blocker = path.join(path.dirname(dir), 'obican-fajl');
fs.writeFileSync(blocker, 'x');
const bad = createLogger(path.join(blocker, 'logs'));
assert.doesNotThrow(() => bad.error('test'));

fs.rmSync(path.dirname(dir), { recursive: true, force: true });
console.log('logger tests passed');
