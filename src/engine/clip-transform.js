'use strict';

// Statičke transformacije klipa (video i slike). Sva polja su opciona; vrednosti koje nedostaju znače "bez promene".
//   positionX / positionY  % okvira projekta, 50 = centar (isto kao keyframe svojstva)
//   scaleX / scaleY        faktor, 1 = klip uklopljen u okvir
//   rotation               stepeni, pozitivno = u smeru kazaljke na satu
//   flipH / flipV          ogledalo po horizontali / vertikali
//   cropLeft/Right/Top/Bottom   % slike klipa koji se odseca (odsečeni deo je providan)
// Redosled primene: crop -> flip -> skala -> rotacija -> pozicija (isto kao u preview-u).

const LIMITS = { scaleMin: 0.05, scaleMax: 4, cropMax: 95, posMin: -300, posMax: 400 };

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(value, min, max, fallback) {
  return Math.min(max, Math.max(min, num(value, fallback)));
}

function normalizeRotation(value) {
  let r = num(value, 0) % 360;
  if (r > 180) r -= 360;
  if (r <= -180) r += 360;
  return Math.abs(r) < 1e-9 ? 0 : r;
}

function transformOf(clip) {
  const c = clip || {};
  let left = clamp(c.cropLeft, 0, LIMITS.cropMax, 0);
  let right = clamp(c.cropRight, 0, LIMITS.cropMax, 0);
  let top = clamp(c.cropTop, 0, LIMITS.cropMax, 0);
  let bottom = clamp(c.cropBottom, 0, LIMITS.cropMax, 0);
  if (left + right > LIMITS.cropMax) {
    const k = LIMITS.cropMax / (left + right);
    left *= k; right *= k;
  }
  if (top + bottom > LIMITS.cropMax) {
    const k = LIMITS.cropMax / (top + bottom);
    top *= k; bottom *= k;
  }
  return {
    posX: clamp(c.positionX, LIMITS.posMin, LIMITS.posMax, 50),
    posY: clamp(c.positionY, LIMITS.posMin, LIMITS.posMax, 50),
    scaleX: clamp(c.scaleX, LIMITS.scaleMin, LIMITS.scaleMax, 1),
    scaleY: clamp(c.scaleY, LIMITS.scaleMin, LIMITS.scaleMax, 1),
    rotation: normalizeRotation(c.rotation),
    flipH: Boolean(c.flipH),
    flipV: Boolean(c.flipV),
    crop: { left, right, top, bottom }
  };
}

function hasCrop(t) {
  return t.crop.left > 0 || t.crop.right > 0 || t.crop.top > 0 || t.crop.bottom > 0;
}

function hasTransform(clip) {
  const t = transformOf(clip);
  return hasCrop(t) || t.rotation !== 0 || t.flipH || t.flipV ||
    Math.abs(t.scaleX - 1) > 1e-6 || Math.abs(t.scaleY - 1) > 1e-6 ||
    Math.abs(t.posX - 50) > 1e-6 || Math.abs(t.posY - 50) > 1e-6;
}

const r6 = value => Number(value.toFixed(6));

// FFmpeg filteri za sliku klipa u rgba formatu (već uklopljenu u okvir, bez crnih traka).
// Vraća i pomeraj centra u pikselima; klip se posle stavlja na providno platno veličine projekta.
function ffmpegContentFilters(clip, width, height) {
  const t = transformOf(clip);
  const filters = [];
  const clear = 'color=black@0:t=fill:replace=1';

  if (t.crop.left > 0) filters.push(`drawbox=x=0:y=0:w='iw*${r6(t.crop.left / 100)}':h=ih:${clear}`);
  if (t.crop.right > 0) filters.push(`drawbox=x='iw*${r6(1 - t.crop.right / 100)}':y=0:w='iw*${r6(t.crop.right / 100)}+1':h=ih:${clear}`);
  if (t.crop.top > 0) filters.push(`drawbox=x=0:y=0:w=iw:h='ih*${r6(t.crop.top / 100)}':${clear}`);
  if (t.crop.bottom > 0) filters.push(`drawbox=x=0:y='ih*${r6(1 - t.crop.bottom / 100)}':w=iw:h='ih*${r6(t.crop.bottom / 100)}+1':${clear}`);

  if (t.flipH) filters.push('hflip');
  if (t.flipV) filters.push('vflip');

  if (Math.abs(t.scaleX - 1) > 1e-6 || Math.abs(t.scaleY - 1) > 1e-6) {
    filters.push(`scale=w='max(2,trunc(iw*${r6(t.scaleX)}+0.5))':h='max(2,trunc(ih*${r6(t.scaleY)}+0.5))':flags=bicubic`);
  }

  if (t.rotation !== 0) {
    const rad = r6(t.rotation * Math.PI / 180);
    filters.push(`rotate=a=${rad}:ow='rotw(${rad})':oh='roth(${rad})':c=black@0:bilinear=1`);
  }

  return {
    filters,
    dx: r6((t.posX - 50) / 100 * width),
    dy: r6((t.posY - 50) / 100 * height)
  };
}

module.exports = {
  LIMITS, transformOf, hasCrop, hasTransform, normalizeRotation, ffmpegContentFilters
};
