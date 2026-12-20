'use strict';

// Verzija u interfejsu mora da se poklapa sa package.json (da ne zaostane kao 0.6.0 u podnožju).
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const html = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');

const shown = [...html.matchAll(/Veggix Home (\d+\.\d+\.\d+)|VIDEO EDITOR · (\d+\.\d+\.\d+)/g)].map(m => m[1] || m[2]);
assert.ok(shown.length >= 2, 'expected the version in the header and in the footer');
for (const v of shown) assert.strictEqual(v, version, `index.html shows ${v}, package.json is ${version}`);

assert.ok(new RegExp(`^## ${version.replace(/\./g, '\\.')}$`, 'm').test(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8')), 'CHANGELOG.md has no section for ' + version);

const snapYaml = path.join(root, 'snap', 'snapcraft.yaml');
if (fs.existsSync(snapYaml)) {
  const m = fs.readFileSync(snapYaml, 'utf8').match(/^version: '([^']+)'/m);
  assert.ok(m && m[1] === version, 'snap/snapcraft.yaml version must be ' + version);
}

console.log('version tests passed');
