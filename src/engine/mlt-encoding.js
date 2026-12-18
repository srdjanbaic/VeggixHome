'use strict';

const QUALITY_MODES = Object.freeze({
  balanced: Object.freeze([
    'vcodec=libx264',
    'preset=medium',
    'crf=20',
    'pix_fmt=yuv420p'
  ]),
  high: Object.freeze([
    'vcodec=libx264',
    'preset=medium',
    'crf=18',
    'pix_fmt=yuv420p'
  ]),
  hardware: Object.freeze([
    'vcodec=h264_vaapi',
    'vaapi_device=/dev/dri/renderD128',
    'pix_fmt=vaapi',
    'qp=23'
  ])
});

function getMltEncodingArgs(quality = 'balanced') {
  const selected = quality || 'balanced';
  if (!Object.prototype.hasOwnProperty.call(QUALITY_MODES, selected)) {
    throw new Error(`Unsupported MLT render quality: ${selected}`);
  }
  return [...QUALITY_MODES[selected]];
}

module.exports = { getMltEncodingArgs, QUALITY_MODES };
