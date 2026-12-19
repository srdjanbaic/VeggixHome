'use strict';

const fs = require('fs');
const path = require('path');

const MAX_BYTES = 1024 * 1024; // 1 MB po fajlu
const KEEP_FILES = 3;          // veggix.log, veggix.log.1, veggix.log.2

function createLogger(dir) {
  const file = path.join(dir, 'veggix.log');

  function ensureDir() {
    fs.mkdirSync(dir, { recursive: true });
  }

  function rotateIfNeeded() {
    let size = 0;
    try { size = fs.statSync(file).size; } catch { return; }
    if (size < MAX_BYTES) return;

    for (let i = KEEP_FILES - 1; i >= 1; i--) {
      const from = i === 1 ? file : `${file}.${i - 1}`;
      const to = `${file}.${i}`;
      try {
        if (fs.existsSync(to)) fs.unlinkSync(to);
        if (fs.existsSync(from)) fs.renameSync(from, to);
      } catch { /* logovanje ne sme da sruši aplikaciju */ }
    }
  }

  function format(level, message) {
    const text = message instanceof Error
      ? (message.stack || message.message)
      : typeof message === 'string' ? message : JSON.stringify(message);
    return `${new Date().toISOString()} [${level}] ${text}\n`;
  }

  function write(level, message) {
    try {
      ensureDir();
      rotateIfNeeded();
      fs.appendFileSync(file, format(level, message), 'utf8');
    } catch { /* ignorisi, logger nikad ne baca grešku */ }
  }

  return {
    file,
    dir,
    info: m => write('INFO', m),
    warn: m => write('WARN', m),
    error: m => write('ERROR', m),
    write
  };
}

module.exports = { createLogger, MAX_BYTES, KEEP_FILES };
