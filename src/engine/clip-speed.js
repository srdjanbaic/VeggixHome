'use strict';

const MIN_SPEED = 0.25;
const MAX_SPEED = 4;
// reverse filter drži sve kadrove u RAM-u, zato ograničavamo dužinu obrnutog klipa.
const MAX_REVERSE_SECONDS = 10;

function clipSpeed(clip) {
  const value = Number(clip && clip.speed);
  if (!Number.isFinite(value) || value <= 0) return 1;
  return Math.min(MAX_SPEED, Math.max(MIN_SPEED, value));
}

function isSpeedChanged(clip) {
  return Math.abs(clipSpeed(clip) - 1) > 1e-6;
}

// atempo prima 0.5–2 po filteru; ostalo se rastavlja na lanac.
function atempoChain(speed) {
  const filters = [];
  let rest = speed;
  while (rest < 0.5 - 1e-9) { filters.push('atempo=0.5'); rest /= 0.5; }
  while (rest > 2 + 1e-9) { filters.push('atempo=2'); rest /= 2; }
  if (Math.abs(rest - 1) > 1e-9 || !filters.length) filters.push(`atempo=${Number(rest.toFixed(6))}`);
  return filters.filter(f => f !== 'atempo=1');
}

// Filteri koji se stavljaju posle atrim/asetpts na audio klipa.
function audioSpeedFilters(clip) {
  const filters = [];
  if (clip && clip.reverse) filters.push('areverse');
  const speed = clipSpeed(clip);
  if (Math.abs(speed - 1) > 1e-6) filters.push(...atempoChain(speed));
  return filters;
}

module.exports = {
  MIN_SPEED, MAX_SPEED, MAX_REVERSE_SECONDS,
  clipSpeed, isSpeedChanged, atempoChain, audioSpeedFilters
};
