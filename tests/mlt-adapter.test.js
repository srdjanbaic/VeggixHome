'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const {
  normalizeProject,
  resolutionSize,
  generateMltXml,
  audioLevelCurve,
  clipOpacityCurve,
  transformRectCurve
} = require('../src/engine/mlt-adapter');

assert.deepEqual(resolutionSize('1920 × 1080'), { width: 1920, height: 1080 });
assert.deepEqual(resolutionSize('1080x1920'), { width: 1080, height: 1920 });

const fixture = {
  projectName: 'Veggix & MLT <phase 2>',
  fps: 25,
  resolution: '640 × 360',
  tracks: [
    { id: 0, name: 'VIDEO 1', type: 'video' },
    { id: 1, name: 'VIDEO 2', type: 'video' },
    { id: 2, name: 'AUDIO 1', type: 'audio' },
    { id: 3, name: 'TEXT 1', type: 'text' }
  ],
  clips: [
    {
      id: 'v1', type: 'color', trackId: 0, mediaPath: 'color:black:test',
      color: 'blue', start: 0, duration: 4, sourceIn: 0,
      brightness: 0.15, contrast: 1.2, saturation: 1.3,
      blur: 2, sharpen: 1.5, glow: 2, glowRadius: 8,
      vignette: 30, grayscale: false, sepia: true,
      fadeIn: 0.5, fadeOut: 0.5, volume: 0.8,
      keyframes: [
        { property: 'positionX', time: 0, value: 50 },
        { property: 'positionX', time: 2, value: 65 },
        { property: 'scaleX', time: 0, value: 1 },
        { property: 'scaleX', time: 2, value: 1.4 },
        { property: 'opacity', time: 0, value: 0.5 },
        { property: 'opacity', time: 2, value: 1 },
        { property: 'brightness', time: 0, value: 0 },
        { property: 'brightness', time: 2, value: 0.4 },
        { property: 'volume', time: 0, value: 0.5 },
        { property: 'volume', time: 2, value: 1 }
      ]
    },
    {
      id: 'v2', type: 'color', trackId: 0, mediaPath: 'color:black:test2',
      color: 'red', start: 3, duration: 3, sourceIn: 0, transition: 'crossfade', grayscale: true
    },
    {
      id: 'a1', type: 'audio', trackId: 2, mediaPath: '/tmp/audio-test.wav',
      start: 0, duration: 4, sourceIn: 1, volume: 0.8,
      audioFadeIn: 0.5, audioFadeOut: 0.75,
      keyframes: [
        { property: 'volume', time: 0, value: 0.5 },
        { property: 'volume', time: 2, value: 1.2 }
      ]
    },
    {
      id: 't1', type: 'text', trackId: 3, start: 1, duration: 2,
      text: 'A long title that should wrap inside the frame & stay safe',
      fontFamily: 'DejaVu Sans', fontSize: 64, fontColor: '#ffffff',
      textAlign: 'center', textX: 50, textY: 50, bold: true,
      outlineWidth: 2, outlineColor: '#000000', background: true,
      backgroundColor: '#202020', shadow: true, fadeIn: 0.25, fadeOut: 0.25
    }
  ]
};

const normalized = normalizeProject(fixture);
assert.equal(normalized.fps, 25);
assert.deepEqual(normalized.resolution, { width: 640, height: 360 });
assert.equal(normalized.clips.length, 4);
assert.equal(normalized.totalFrames, 150);
assert.equal(normalized.tracks[0].lanes.length, 2);
assert.equal(normalized.clips[0].transitionOutFrames, 25);
assert.equal(normalized.clips[1].transitionInFrames, 25);
assert.ok(normalized.warnings.some(w => w.includes('senka teksta')));
assert.ok(normalized.warnings.some(w => w.includes('Glow nije mapiran')));

const video = normalized.clips.find(c => c.id === 'v1');
const audio = normalized.clips.find(c => c.id === 'a1');
const opacityCurve = clipOpacityCurve(video);
const audioCurve = audioLevelCurve(audio);
const rectCurve = transformRectCurve(video);
assert.match(opacityCurve, /0=/);
assert.match(audioCurve, /0=-60/);
assert.match(rectCurve, /0=0%\/0%:100%x100%:0%/);
assert.match(rectCurve, /50=/);

const xml = generateMltXml(fixture);
if (process.env.MLT_ADAPTER_XML_OUT) {
  fs.writeFileSync(process.env.MLT_ADAPTER_XML_OUT, xml, 'utf8');
}
assert.ok(xml.startsWith('<?xml version="1.0"'));
assert.ok(xml.includes('Veggix &amp; MLT &lt;phase 2&gt;'));
assert.ok(xml.includes('frame_rate_num="25"'));
assert.ok(xml.includes('hide="video"'));
assert.ok(xml.includes('hide="audio"'));
assert.ok(xml.includes('<property name="mlt_service">qtext</property>'));
assert.ok(xml.includes('<property name="mlt_service">avfilter.eq</property>'));
assert.ok(xml.includes('<property name="mlt_service">avfilter.gblur</property>'));
assert.ok(xml.includes('<property name="mlt_service">avfilter.unsharp</property>'));
assert.ok(!xml.includes('movit.glow'), 'Glow is explicitly deferred to the FFmpeg renderer');
assert.ok(xml.includes('<property name="mlt_service">avfilter.vignette</property>'));
assert.ok(!xml.includes('movit.'), 'the MLT tractor must not contain GLSL/Movit filters');
assert.ok(xml.includes('<property name="mlt_service">affine</property>'));
assert.ok(xml.includes('<property name="mlt_service">volume</property>'));
assert.ok(xml.includes('<property name="mlt_service">sepia</property>'));
assert.ok(xml.includes('<property name="av.saturation">0</property>'), 'grayscale should force saturation to zero');
assert.ok(xml.includes('<property name="bgcolour">#202020</property>'), 'title background color should be preserved');
assert.ok(xml.includes('<property name="transition.rect">'));
assert.ok(xml.includes('<property name="av.sigma">'));
assert.ok(xml.includes('<property name="av.luma_amount">'));
assert.ok(xml.includes('<property name="av.angle">'));
assert.ok(xml.includes('<property name="level">'));
assert.ok(xml.includes('<property name="opacity">'));
assert.ok(xml.includes('Hello') === false, 'fixture should not accidentally include stale title text');
assert.ok(xml.includes('A long title that should wrap inside the frame &amp; stay safe'));
assert.ok(xml.includes('qtblend'));

const defaults = normalizeProject({
  fps: 25, resolution: '640x360',
  tracks: [{ id: 0, type: 'video' }],
  clips: [{ id: 'plain', type: 'color', trackId: 0, mediaPath: 'color:black', start: 0, duration: 1 }]
});
assert.equal(defaults.warnings.length, 0, 'plain projects should not generate migration warnings');

const dissolve = normalizeProject({
  fps: 25, tracks: [{ id: 0, type: 'video' }],
  clips: [
    { id: 'd1', type: 'color', trackId: 0, mediaPath: 'color:black', start: 0, duration: 2 },
    { id: 'd2', type: 'color', trackId: 0, mediaPath: 'color:black', start: 1, duration: 2, transition: 'dissolve' }
  ]
});
assert.ok(dissolve.warnings.some(w => w.includes('linearni crossfade')));

assert.throws(() => normalizeProject({ fps: 0, clips: [] }), /FPS/);
assert.throws(() => normalizeProject({ fps: 25, resolution: { width: 0, height: 10 }, clips: [] }), /rezolucija/i);
assert.throws(() => normalizeProject({
  fps: 25,
  clips: [{ id: 'bad', type: 'video', trackId: 0, start: 0, duration: 1 }]
}), /mediaPath/);

console.log('PASS: MLT mapping for video/audio/text, clip fades, audio gain, color effects, CPU blur, sharpen, vignette, affine transforms, keyframes and crossfade lanes.');
console.log(`INFO: ${normalized.warnings.length} explicit migration warning(s) in fixture.`);
