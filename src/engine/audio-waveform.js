'use strict';

function aggregateWaveform(buffer, barCount = 240) {
  if (!Buffer.isBuffer(buffer)) {
    throw new TypeError('Waveform input must be a Buffer.');
  }

  const sampleCount = Math.floor(buffer.length / 4);
  const bars = Math.max(1, Math.min(1000, Math.floor(barCount) || 240));

  if (!sampleCount) return [];

  const peaks = new Array(bars).fill(0);

  for (let i = 0; i < sampleCount; i++) {
    const sample = buffer.readFloatLE(i * 4);
    if (!Number.isFinite(sample)) continue;

    const index = Math.min(
      bars - 1,
      Math.floor(i * bars / sampleCount)
    );

    peaks[index] = Math.max(
      peaks[index],
      Math.min(1, Math.abs(sample))
    );
  }

  return peaks;
}

module.exports = { aggregateWaveform };
