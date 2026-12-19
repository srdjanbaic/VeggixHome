'use strict';

const fs = require('fs');
const path = require('path');

const FORMAT = 'veggix-vegas';
const CURRENT_VERSION = 7;

// Svaki korak podiže projekat za tačno jednu verziju.
// Kad dodate novu verziju formata: podignite CURRENT_VERSION i dodajte korak ovde.
const MIGRATIONS = {
  // 1..4 -> 5: osiguraj da obavezna polja postoje (starije verzije su ih ponekad izostavljale).
  1: normalize,
  2: normalize,
  3: normalize,
  4: normalize,
  // 5 -> 6: klipovi dobijaju opciona polja speed i reverse (podrazumevano 1 i false).
  // Stariji programi bi ih tiho ignorisali, zato je format podignut: oni odbijaju v6.
  5: normalize,
  // 6 -> 7: klipovi dobijaju opciona polja za transformaciju (positionX/Y, scaleX/Y, rotation, flipH/V, crop*).
  6: normalize
};

function normalize(data) {
  return {
    ...data,
    media: Array.isArray(data.media) ? data.media : [],
    clips: Array.isArray(data.clips) ? data.clips : [],
    markers: Array.isArray(data.markers) ? data.markers : []
  };
}

// Vraća { ok:true, data } ili { ok:false, error } (poruka razumljiva korisniku).
function migrateProject(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'The file is not a valid Veggix project.' };
  }
  if (raw.format !== FORMAT) {
    return { ok: false, error: 'Unsupported project file (unknown format).' };
  }

  let version = Number.isInteger(raw.version) && raw.version >= 1 ? raw.version : 1;
  if (version > CURRENT_VERSION) {
    return {
      ok: false,
      error: `This project was saved by a newer Veggix Home (format v${version}). Please update the application.`
    };
  }

  let data = { ...raw };
  while (version < CURRENT_VERSION) {
    data = MIGRATIONS[version](data);
    version += 1;
    data.version = version;
  }
  return { ok: true, data };
}

// Atomično snimanje: upiše u privremeni fajl pa preimenuje; prethodna verzija ostaje kao .bak.
function saveProjectFile(filePath, data) {
  const tmp = `${filePath}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  if (fs.existsSync(filePath)) {
    try { fs.copyFileSync(filePath, `${filePath}.bak`); } catch { /* backup je opcion */ }
  }
  fs.renameSync(tmp, filePath);
}

function loadProjectFile(filePath) {
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    return { ok: false, error: `Could not read the project file: ${error.message}` };
  }
  return migrateProject(raw);
}

module.exports = {
  FORMAT, CURRENT_VERSION, migrateProject, saveProjectFile, loadProjectFile
};
