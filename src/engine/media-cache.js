'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB
const STALE_PART_MS = 60 * 60 * 1000;              // nedovršeni .part fajlovi stariji od 1 h se brišu

// Ključ zavisi od putanje, veličine i vremena izmene: ako se izvorni fajl promeni, keš se sam poništava.
function cacheKey(filePath, stat) {
  return crypto
    .createHash('sha1')
    .update(`${filePath}|${stat.size}|${Math.floor(stat.mtimeMs)}`)
    .digest('hex')
    .slice(0, 24);
}

function walkFiles(dir) {
  const out = [];
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function createMediaCache(rootDir, { maxBytes = DEFAULT_MAX_BYTES } = {}) {
  function dirFor(kind) {
    const dir = path.join(rootDir, kind);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  function pathFor(kind, key, ext) {
    return path.join(dirFor(kind), `${key}.${ext}`);
  }

  // Privremena putanja zadržava ekstenziju jer je ffmpeg koristi za izbor formata.
  function tmpPathFor(kind, key, ext) {
    return path.join(dirFor(kind), `${key}.part.${ext}`);
  }

  function has(kind, key, ext) {
    try { return fs.statSync(pathFor(kind, key, ext)).size > 0; } catch { return false; }
  }

  function touch(file) {
    try {
      const now = new Date();
      fs.utimesSync(file, now, now);
    } catch { /* nije kritično */ }
  }

  function commit(tmpFile, finalFile) {
    fs.renameSync(tmpFile, finalFile);
  }

  function readJson(kind, key) {
    const file = path.join(rootDir, kind, `${key}.json`);
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      touch(file);
      return data;
    } catch {
      return null;
    }
  }

  function writeJson(kind, key, data) {
    try {
      const final = pathFor(kind, key, 'json');
      const tmp = tmpPathFor(kind, key, 'json');
      fs.writeFileSync(tmp, JSON.stringify(data), 'utf8');
      commit(tmp, final);
      return true;
    } catch {
      return false;
    }
  }

  function stats() {
    let bytes = 0;
    let files = 0;
    for (const file of walkFiles(rootDir)) {
      try { bytes += fs.statSync(file).size; files += 1; } catch { /* preskoči */ }
    }
    return { bytes, files };
  }

  // Briše stare .part fajlove, pa najstarije fajlove dok ukupno ne padne na 80% limita.
  function prune() {
    const now = Date.now();
    const entries = [];
    let total = 0;
    let removed = 0;
    let freed = 0;

    for (const file of walkFiles(rootDir)) {
      let st;
      try { st = fs.statSync(file); } catch { continue; }

      if (file.includes('.part.') && now - st.mtimeMs > STALE_PART_MS) {
        try { fs.unlinkSync(file); removed += 1; freed += st.size; } catch { /* preskoči */ }
        continue;
      }
      entries.push({ file, size: st.size, mtimeMs: st.mtimeMs });
      total += st.size;
    }

    if (total > maxBytes) {
      const target = maxBytes * 0.8;
      entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
      for (const entry of entries) {
        if (total <= target) break;
        try {
          fs.unlinkSync(entry.file);
          total -= entry.size;
          removed += 1;
          freed += entry.size;
        } catch { /* preskoči */ }
      }
    }
    return { removed, freed, totalBytes: total };
  }

  function clear() {
    const before = stats();
    fs.rmSync(rootDir, { recursive: true, force: true });
    return before;
  }

  return {
    rootDir, pathFor, tmpPathFor, has, touch, commit,
    readJson, writeJson, stats, prune, clear
  };
}

// Red čekanja sa ograničenim brojem istovremenih poslova.
function createQueue(concurrency = 1) {
  let active = 0;
  const waiting = [];

  function next() {
    if (active >= concurrency || !waiting.length) return;
    const { task, resolve, reject } = waiting.shift();
    active += 1;
    Promise.resolve()
      .then(task)
      .then(resolve, reject)
      .finally(() => { active -= 1; next(); });
  }

  return {
    run(task) {
      return new Promise((resolve, reject) => {
        waiting.push({ task, resolve, reject });
        next();
      });
    }
  };
}

module.exports = { cacheKey, createMediaCache, createQueue, DEFAULT_MAX_BYTES };
