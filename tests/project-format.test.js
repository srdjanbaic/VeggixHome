'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  CURRENT_VERSION, migrateProject, saveProjectFile, loadProjectFile
} = require('../src/engine/project-format');

// Neispravni ulazi
assert.strictEqual(migrateProject(null).ok, false);
assert.strictEqual(migrateProject([]).ok, false);
assert.strictEqual(migrateProject({ format: 'nesto-drugo' }).ok, false);

// Projekat iz novije verzije se odbija sa jasnom porukom
const newer = migrateProject({ format: 'veggix-vegas', version: CURRENT_VERSION + 1 });
assert.strictEqual(newer.ok, false);
assert.match(newer.error, /newer/);

// Stari projekat bez version/media/clips se migrira
const old = migrateProject({ format: 'veggix-vegas', projectName: 'Stari' });
assert.strictEqual(old.ok, true);
assert.strictEqual(old.data.version, CURRENT_VERSION);
assert.deepStrictEqual(old.data.media, []);
assert.deepStrictEqual(old.data.clips, []);
assert.deepStrictEqual(old.data.markers, []);
assert.strictEqual(old.data.projectName, 'Stari');

// Aktuelna verzija prolazi nepromenjena
const cur = migrateProject({ format: 'veggix-vegas', version: CURRENT_VERSION, clips: [{ id: 1 }], media: [], markers: [] });
assert.strictEqual(cur.ok, true);
assert.deepStrictEqual(cur.data.clips, [{ id: 1 }]);

// Snimanje i učitavanje, uključujući .bak
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'veggix-test-'));
const file = path.join(dir, 'p.vgx');
saveProjectFile(file, { format: 'veggix-vegas', version: CURRENT_VERSION, projectName: 'A', clips: [], media: [], markers: [] });
saveProjectFile(file, { format: 'veggix-vegas', version: CURRENT_VERSION, projectName: 'B', clips: [], media: [], markers: [] });
assert.strictEqual(loadProjectFile(file).data.projectName, 'B');
assert.strictEqual(loadProjectFile(file + '.bak').data.projectName, 'A');
assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['p.vgx', 'p.vgx.bak']); // nema zaostalih .tmp fajlova

// Pokvaren fajl ne baca grešku nego vraća poruku
fs.writeFileSync(file, '{ pokvareno', 'utf8');
const broken = loadProjectFile(file);
assert.strictEqual(broken.ok, false);
assert.match(broken.error, /Could not read/);

fs.rmSync(dir, { recursive: true, force: true });
console.log('project-format tests passed');
