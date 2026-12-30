const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn, execFileSync } = require('child_process');
const os = require('os');
const { getMltEncodingArgs } = require('./src/engine/mlt-encoding');
const { aggregateWaveform } = require('./src/engine/audio-waveform');
const { createLogger } = require('./src/engine/logger');
const { saveProjectFile, loadProjectFile } = require('./src/engine/project-format');
const { clipSpeed, isSpeedChanged, audioSpeedFilters, MAX_REVERSE_SECONDS } = require('./src/engine/clip-speed');
const { hasTransform, ffmpegContentFilters } = require('./src/engine/clip-transform');
const { hasTextKeyframes, textKeyframeExpression } = require('./src/engine/text-keyframes');
const { trimClipsToRange } = require('./src/engine/preview-range');
const { bridgeTinyGaps, snapToFrames } = require('./src/engine/timeline-gaps');
const {
  GIF_MAX_SECONDS, clampGifFps, visualTimelineEnd, buildAudioExport, buildGifArgs
} = require('./src/engine/export-modes');
const { cacheKey: mediaCacheKey, createMediaCache, createQueue } = require('./src/engine/media-cache');

let win;
let logger = createLogger(path.join(os.tmpdir(), 'veggix-logs')); // zamenjuje se u whenReady
let mediaCache = null;                                            // kreira se u whenReady
const thumbQueue = createQueue(3);
const proxyQueue = createQueue(1);
const activeFfmpeg = new Set();

process.on('uncaughtException', error => {
  logger.error(error);
});
process.on('unhandledRejection', reason => {
  logger.error(reason instanceof Error ? reason : new Error(String(reason)));
});

// Provera da li video-fajl sadrži audio-stream.
function probeAudioStream(filePath) {
  return new Promise(resolve => {
    const proc = spawn('ffprobe', [
      '-v', 'error',
      '-select_streams', 'a:0',
      '-show_entries', 'stream=codec_type',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      filePath
    ]);

    let output = '';

    proc.stdout.on('data', data => output += data);
    proc.on('close', code => {
      resolve(code === 0 && output.trim() === 'audio');
    });
    proc.on('error', () => resolve(false));
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1600,
    height: 980,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#17191d',
    icon: path.join(__dirname, 'build/icons/png/512x512.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  win.loadFile(path.join(__dirname, 'src/index.html'));

  // Closing the window (X, Alt+F4, Ctrl+Q) first asks the editor whether the project has unsaved changes.
  win.on('close', event => {
    if (forceClose || !win || win.isDestroyed()) return;
    const contents = win.webContents;
    if (contents.isDestroyed() || contents.isCrashed() || contents.isLoading()) return;
    event.preventDefault();
    contents.send('app:close-requested');
    clearTimeout(closeAckTimer);
    // If the editor does not answer (it is frozen), do not trap the user in the window.
    closeAckTimer = setTimeout(() => {
      forceClose = true;
      if (win && !win.isDestroyed()) win.close();
    }, 5000);
  });

  win.on('closed', () => {
    clearTimeout(closeAckTimer);
    forceClose = false;
  });
}

let forceClose = false;
let closeAckTimer = null;

ipcMain.on('app:close-ack', () => {
  clearTimeout(closeAckTimer);
});

ipcMain.on('app:close-now', () => {
  clearTimeout(closeAckTimer);
  forceClose = true;
  if (win && !win.isDestroyed()) win.close();
});

ipcMain.handle('app:confirm-unsaved', async () => {
  const result = await dialog.showMessageBox(win, {
    type: 'question',
    buttons: ['Save', "Don't Save", 'Cancel'],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
    title: 'Unsaved changes',
    message: 'Save the project before closing?',
    detail: 'Your changes will be lost if you do not save them.'
  });
  return ['save', 'discard', 'cancel'][result.response] || 'cancel';
});

app.whenReady().then(() => {
  logger = createLogger(path.join(app.getPath('userData'), 'logs'));
  logger.info(`Veggix Home ${app.getVersion()} started (Electron ${process.versions.electron}, ${process.platform})`);
  try {
    mediaCache = createMediaCache(path.join(app.getPath('userData'), 'cache'));
    const pruned = mediaCache.prune();
    logger.info(`Media cache: ${(pruned.totalBytes / 1048576).toFixed(0)} MB in use, removed ${pruned.removed} old file(s)`);
  } catch (error) {
    logger.error(error);
  }
  createWindow();

  app.on('activate', () => {
    if (!BrowserWindow.getAllWindows().length) createWindow();
  });
});

app.on('before-quit', () => {
  for (const proc of activeFfmpeg) {
    try { proc.kill('SIGKILL'); } catch { /* već završen */ }
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.on('audio:debug-log', (_event, data) => {
  try {
    fs.appendFileSync('/tmp/veggix-audio-debug.log', String(data) + '\\n', 'utf8');
  } catch (error) {
    console.error('Audio debug log error:', error);
  }
});

ipcMain.handle('media:open', async () => {
  const result = await dialog.showOpenDialog(win, {
    properties: ['openFile', 'multiSelections'],
    filters: [
      {
        name: 'Media',
        extensions: [
          'mp4', 'mkv', 'mov', 'webm', 'avi',
          'mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac',
          'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'
        ]
      },
      { name: 'All files', extensions: ['*'] }
    ]
  });

  return result.canceled
    ? []
    : result.filePaths.map(filePath => ({
        path: filePath,
        name: path.basename(filePath),
        url: require('url').pathToFileURL(filePath).href
      }));
});

ipcMain.handle('project:save', async (_e, data) => {
  const result = await dialog.showSaveDialog(win, {
    defaultPath: 'Veggix-project.vgx',
    filters: [{ name: 'Veggix Project', extensions: ['vgx', 'json'] }]
  });

  if (result.canceled || !result.filePath) return null;

  try {
    saveProjectFile(result.filePath, data);
    logger.info(`Project saved: ${result.filePath}`);
    return result.filePath;
  } catch (error) {
    logger.error(error);
    dialog.showErrorBox('Could not save project', error.message);
    return null;
  }
});

ipcMain.handle('project:open', async () => {
  const result = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [{ name: 'Veggix Project', extensions: ['vgx', 'json'] }]
  });

  if (result.canceled || !result.filePaths[0]) return null;

  const loaded = loadProjectFile(result.filePaths[0]);
  if (!loaded.ok) {
    logger.warn(`Project open failed (${result.filePaths[0]}): ${loaded.error}`);
    dialog.showErrorBox('Could not open project', loaded.error);
    return null;
  }
  logger.info(`Project opened: ${result.filePaths[0]}`);
  return loaded.data;
});

ipcMain.on('log:write', (_event, payload) => {
  const level = ['info', 'warn', 'error'].includes(payload && payload.level) ? payload.level : 'info';
  logger[level](`[renderer] ${String(payload && payload.message).slice(0, 4000)}`);
});

ipcMain.handle('log:open-folder', async () => {
  await shell.openPath(logger.dir);
  return logger.file;
});

ipcMain.handle('media:probe', async (_e, filePath) => {
  return new Promise(resolve => {
    const proc = spawn('ffprobe', [
      '-v', 'error',
      '-show_entries',
      'format=duration:stream=codec_type,width,height,codec_name,sample_rate,channels',
      '-of', 'json',
      filePath
    ]);

    let output = '';

    proc.stdout.on('data', data => output += data);
    proc.on('close', code => {
      try {
        resolve(code === 0 ? JSON.parse(output) : null);
      } catch {
        resolve(null);
      }
    });
    proc.on('error', () => resolve(null));
  });
});


// Generate a compact waveform from real decoded audio samples.
const waveformCache = new Map();

ipcMain.handle('media:waveform', async (_event, filePath) => {
  try {
    if (typeof filePath !== 'string' || !filePath.trim()) return null;

    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return null;

    const cacheKey = `${filePath}:${stat.size}:${stat.mtimeMs}`;
    if (waveformCache.has(cacheKey)) {
      return waveformCache.get(cacheKey);
    }

    // Keš na disku preživljava restart programa (1800 = broj stubića u waveform-u).
    const diskKey = `${mediaCacheKey(filePath, stat)}-w1800`;
    const fromDisk = mediaCache && mediaCache.readJson('waveform', diskKey);
    if (Array.isArray(fromDisk) && fromDisk.length) {
      waveformCache.set(cacheKey, fromDisk);
      return fromDisk;
    }

    const peaks = await new Promise(resolve => {
      const chunks = [];
      let totalBytes = 0;
      let failed = false;

      const proc = spawn('ffmpeg', [
        '-v', 'error',
        '-nostdin',
        '-i', filePath,
        '-map', '0:a:0',
        '-vn',
        '-ac', '1',
        '-ar', '200',
        '-t', '7200',
        '-f', 'f32le',
        'pipe:1'
      ]);

      proc.stdout.on('data', chunk => {
        totalBytes += chunk.length;

        if (totalBytes > 8 * 1024 * 1024) {
          failed = true;
          proc.kill('SIGKILL');
          return;
        }

        chunks.push(chunk);
      });

      proc.on('error', () => resolve(null));

      proc.on('close', code => {
        if (failed || code !== 0 || !totalBytes) {
          resolve(null);
          return;
        }

        try {
          resolve(aggregateWaveform(Buffer.concat(chunks), 1800));
        } catch {
          resolve(null);
        }
      });
    });

    if (!Array.isArray(peaks) || !peaks.length) return null;

    waveformCache.set(cacheKey, peaks);
    if (mediaCache) mediaCache.writeJson('waveform', diskKey, peaks);

    while (waveformCache.size > 80) {
      waveformCache.delete(waveformCache.keys().next().value);
    }

    return peaks;
  } catch (error) {
    console.error('Audio waveform generation failed:', error);
    return null;
  }
});


// --------------------------------------------------
// MEDIA CACHE: thumbnails and preview proxies
// --------------------------------------------------

function runFfmpeg(args, { lowPriority = false } = {}) {
  return new Promise(resolve => {
    let stderr = '';
    const proc = spawn('ffmpeg', args);
    activeFfmpeg.add(proc);

    if (lowPriority) {
      try { os.setPriority(proc.pid, 10); } catch { /* nije kritično */ }
    }

    proc.stderr.on('data', chunk => {
      stderr = (stderr + chunk).slice(-2000);
    });
    proc.on('error', error => {
      activeFfmpeg.delete(proc);
      logger.error(`ffmpeg failed to start: ${error.message}`);
      resolve(false);
    });
    proc.on('close', code => {
      activeFfmpeg.delete(proc);
      if (code !== 0) logger.warn(`ffmpeg exited with code ${code}: ${stderr.trim().slice(-500)}`);
      resolve(code === 0);
    });
  });
}

// Kratak pregled klipova za log: odmah se vidi da li su speed/reverse stigli do renderera.
function describeClips(clips) {
  return (Array.isArray(clips) ? clips : []).map(c =>
    `${c.type}[track ${c.trackId}] start=${Number(c.start).toFixed(2)} dur=${Number(c.duration).toFixed(2)} ` +
    `in=${Number(c.sourceIn || 0).toFixed(2)} speed=${c.speed === undefined ? 'unset' : c.speed} reverse=${Boolean(c.reverse)}`
  ).join(' | ');
}

function validMediaFile(filePath) {
  if (typeof filePath !== 'string' || !filePath.trim()) return null;
  try {
    const stat = fs.statSync(filePath);
    return stat.isFile() ? stat : null;
  } catch {
    return null;
  }
}

ipcMain.handle('media:thumbnail', (_event, filePath, kind, atSeconds) => thumbQueue.run(async () => {
  try {
    const stat = validMediaFile(filePath);
    if (!stat || !mediaCache) return null;

    // Optional time: thumbnail of the frame where a clip starts (rounded to 0.1 s).
    const at = kind === 'video' && Number(atSeconds) > 0 ? Math.round(Number(atSeconds) * 10) / 10 : 0;
    // 's240': sharper thumbnails (240 px high); older small thumbnails in the cache are simply not used any more
    const key = mediaCacheKey(filePath, stat) + '-s240' + (at ? `-t${Math.round(at * 10)}` : '');
    const finalFile = mediaCache.pathFor('thumb', key, 'jpg');
    const toUrl = file => require('url').pathToFileURL(file).href;

    if (mediaCache.has('thumb', key, 'jpg')) {
      mediaCache.touch(finalFile);
      return toUrl(finalFile);
    }

    const tmp = mediaCache.tmpPathFor('thumb', key, 'jpg');
    const seeks = kind === 'image' ? [0] : at ? [at, 0] : [1, 0]; // kadar posle 1 s (ili na zadatom vremenu), a ako ne uspe, prvi kadar
    let ok = false;

    for (const seek of seeks) {
      const args = ['-v', 'error', '-nostdin', '-y'];
      if (seek) args.push('-ss', String(seek));
      args.push('-i', filePath, '-frames:v', '1', '-vf', 'scale=-2:240:flags=lanczos', '-q:v', '2', tmp);
      ok = await runFfmpeg(args) && fs.existsSync(tmp) && fs.statSync(tmp).size > 0;
      if (ok) break;
    }

    if (!ok) {
      try { fs.unlinkSync(tmp); } catch { /* ne postoji */ }
      return null;
    }
    mediaCache.commit(tmp, finalFile);
    return toUrl(finalFile);
  } catch (error) {
    logger.error(error);
    return null;
  }
}));

// Proxy: manja kopija videa (kraća strana 540 px, česti ključni kadrovi) samo za glatki preview.
// Export i Render Preview i dalje koriste originalni fajl.
ipcMain.handle('media:proxy', (_event, filePath) => proxyQueue.run(async () => {
  try {
    const stat = validMediaFile(filePath);
    if (!stat || !mediaCache) return null;

    const key = mediaCacheKey(filePath, stat);
    const finalFile = mediaCache.pathFor('proxy', key, 'mp4');
    const toUrl = file => require('url').pathToFileURL(file).href;

    if (mediaCache.has('proxy', key, 'mp4')) {
      mediaCache.touch(finalFile);
      return toUrl(finalFile);
    }

    const tmp = mediaCache.tmpPathFor('proxy', key, 'mp4');
    const started = Date.now();
    logger.info(`Proxy started: ${filePath}`);

    const ok = await runFfmpeg([
      '-v', 'error', '-nostdin', '-y',
      '-i', filePath,
      '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn',
      '-vf', "scale=w='if(gt(iw,ih),-2,540)':h='if(gt(iw,ih),540,-2)':flags=fast_bilinear",
      '-fps_mode', 'passthrough',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28',
      '-g', '12', '-keyint_min', '12', '-sc_threshold', '0',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '96k',
      '-movflags', '+faststart',
      tmp
    ], { lowPriority: true });

    if (!ok || !fs.existsSync(tmp) || fs.statSync(tmp).size === 0) {
      try { fs.unlinkSync(tmp); } catch { /* ne postoji */ }
      logger.warn(`Proxy failed: ${filePath}`);
      return null;
    }

    mediaCache.commit(tmp, finalFile);
    logger.info(`Proxy ready in ${((Date.now() - started) / 1000).toFixed(1)} s: ${filePath}`);
    return toUrl(finalFile);
  } catch (error) {
    logger.error(error);
    return null;
  }
}));

ipcMain.handle('cache:stats', async () => (mediaCache ? mediaCache.stats() : { bytes: 0, files: 0 }));

ipcMain.handle('cache:clear', async () => {
  if (!mediaCache) return { bytes: 0, files: 0 };
  const before = mediaCache.clear();
  logger.info(`Media cache cleared (${(before.bytes / 1048576).toFixed(0)} MB)`);
  return before;
});


// --------------------------------------------------
// VIDEO RENDERING
// --------------------------------------------------

let activeRender = null;

/**
 * MLT is the default renderer for MP4 / H.264 VAAPI exports.
 * FFmpeg remains available as an alternative for MKV, WebM and projects
 * containing features that are not yet supported by the MLT adapter.
 */
async function executeMltRender(options, progressChannel = 'render:progress') {
  if (activeRender) throw new Error('Render is already running.');

  const outputPath = options.outputPath;
  if (!outputPath) throw new Error('No output location was selected.');
  if (path.extname(outputPath).toLowerCase() !== '.mp4') {
    throw new Error('The MLT renderer currently supports MP4 only. Select FFmpeg for MKV or WebM.');
  }
  if (!Array.isArray(options.clips) || !options.clips.length) {
    throw new Error('The timeline is empty.');
  }
  if (!Array.isArray(options.tracks)) {
    throw new Error('Project track data is missing. Save the project and try again.');
  }
  const renderQuality = options.renderQuality || 'balanced';
  const encodingArgs = getMltEncodingArgs(renderQuality);

  if (renderQuality === 'hardware' && !fs.existsSync('/dev/dri/renderD128')) {
    throw new Error('MLT VAAPI device not found (/dev/dri/renderD128). Choose Balanced or High Quality.');
  }
  try {
    execFileSync('melt', ['-version'], { stdio: 'ignore' });
  } catch {
    throw new Error('MLT (melt) is not installed. Install the melt package or select the FFmpeg renderer.');
  }

  const { normalizeProject, generateMltXml } = require('./src/engine/mlt-adapter');
  const projectOptions = {
    projectName: options.projectName || 'Veggix Home',
    clips: bridgeTinyGaps(options.clips, options.fps),
    tracks: options.tracks,
    fps: options.fps,
    resolution: options.resolution
  };
  logger.info(`MLT export, clips: ${describeClips(options.clips)}`);
  const normalized = normalizeProject(projectOptions);
  if (!normalized.clips.some(clip => clip.kind === 'video')) {
    throw new Error('MLT export requires at least one video, image, or color clip.');
  }
  if (normalized.warnings.length) {
    throw new Error(
      'MLT export was not started because the project contains features that are not fully supported yet:\n• ' +
      normalized.warnings.join('\n• ') +
      '\n\nSelect the FFmpeg renderer to preserve the current effects behavior.'
    );
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'veggix-mlt-'));
  const xmlPath = path.join(tempDir, 'project.mlt');
  fs.writeFileSync(xmlPath, generateMltXml(projectOptions), 'utf8');
  try { fs.rmSync(outputPath, { force: true }); } catch {}

  const args = [
    xmlPath,
    '-consumer', `avformat:${outputPath}`,
    ...encodingArgs,
    'real_time=-1'
  ];
  if (normalized.clips.some(clip => clip.kind === 'audio')) {
    args.splice(args.length - 1, 0, 'acodec=aac', 'ab=192k');
  }

  return await new Promise((resolve, reject) => {
    const child = spawn('melt', args);
    activeRender = child;
    let log = '';
    let settled = false;
    const cleanup = () => {
      if (activeRender === child) activeRender = null;
      try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
    };
    const report = chunk => {
      log = (log + chunk.toString()).slice(-12000);
      const matches = [...log.matchAll(/Current Position:\s*(\d+)/g)];
      if (!matches.length || !win || win.isDestroyed()) return;
      const frame = Number(matches[matches.length - 1][1]);
      const seconds = frame / normalized.fps;
      const hh = String(Math.floor(seconds / 3600)).padStart(2, '0');
      const mm = String(Math.floor(seconds % 3600 / 60)).padStart(2, '0');
      const ss = (seconds % 60).toFixed(2).padStart(5, '0');
      win.webContents.send(progressChannel, {
        time: `${hh}:${mm}:${ss}`,
        percent: Math.min(99, Math.round((frame / Math.max(1, normalized.totalFrames)) * 100))
      });
    };
    child.stdout.on('data', report);
    child.stderr.on('data', report);
    child.on('error', error => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(`Unable to start MLT: ${error.message}`));
    });
    child.on('close', code => {
      if (settled) return;
      settled = true;
      cleanup();
      if (code === 0 && fs.existsSync(outputPath)) {
        try {
          const codec = execFileSync('ffprobe', [
            '-v', 'error', '-select_streams', 'v:0',
            '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', outputPath
          ], { encoding: 'utf8' }).trim();
          if (codec !== 'h264' || fs.statSync(outputPath).size === 0) {
            throw new Error(`Unexpected output video codec: ${codec || 'nepoznat'}.`);
          }
          resolve({ success: true, outputPath, renderer: 'mlt', warnings: [] });
        } catch (error) {
          reject(new Error(`MLT finished, but MP4 validation failed: ${error.message}`));
        }
      } else {
        reject(new Error(log.slice(-3000) || `MLT exited with code ${code}.`));
      }
    });
  });
}

ipcMain.handle('render:cancel', async () => {
  if (!activeRender) return false;

  activeRender.kill('SIGTERM');
  activeRender = null;
  return true;
});

async function executeRender(options, progressChannel = 'render:progress') {
  if (activeRender) {
    throw new Error('Render is already running.');
  }

  const outputPath = options.outputPath;

  if (!outputPath) {
    throw new Error('No output location was selected.');
  }

  const fps = Number(options.fps);
  if (![24, 25, 30, 50, 60].includes(fps)) {
    throw new Error('Invalid project frame rate. Allowed values are 24, 25, 30, 50, and 60.');
  }

  const resolutionMatch = String(options.resolution || '1920 × 1080')
    .match(/^(\d+)\s*[×x]\s*(\d+)$/i);

  if (!resolutionMatch) {
    throw new Error('Invalid project resolution.');
  }

  const W = Number(resolutionMatch[1]);
  const H = Number(resolutionMatch[2]);

  if (!Number.isInteger(W) || !Number.isInteger(H) ||
      W < 16 || H < 16 || W > 8192 || H > 8192 ||
      W % 2 !== 0 || H % 2 !== 0) {
    throw new Error('Width and height must be even numbers between 16 and 8192 pixels.');
  }

  // Gaps shorter than about one frame would show up as black frames, so they are closed.
  const allClips = snapToFrames(bridgeTinyGaps(Array.isArray(options.clips) ? options.clips : [], fps), fps);

  const videoClips = allClips
    .filter(clip =>
      (clip.type === 'video' || clip.type === 'image' || clip.type === 'color') &&
      (clip.type === 'color' || (clip.mediaPath && fs.existsSync(clip.mediaPath)))
    )
    .map(clip => ({
      ...clip,
      start: Math.max(0, Number(clip.start) || 0),
      duration: Math.max(0.05, Number(clip.duration) || 0.05),
      sourceIn: Math.max(0, Number(clip.sourceIn) || 0),
      trackId: Number(clip.trackId) || 0,
      speed: clip.type === 'video' ? clipSpeed(clip) : 1,
      reverse: clip.type === 'video' && Boolean(clip.reverse)
    }))
    .sort((a, b) =>
      a.trackId - b.trackId || a.start - b.start
    );

  const audioClips = allClips
    .filter(clip =>
      clip.type === 'audio' &&
      clip.mediaPath &&
      fs.existsSync(clip.mediaPath)
    )
    .map(clip => ({
      ...clip,
      start: Math.max(0, Number(clip.start) || 0),
      duration: Math.max(0.05, Number(clip.duration) || 0.05),
      sourceIn: Math.max(0, Number(clip.sourceIn) || 0),
      speed: clipSpeed(clip),
      reverse: Boolean(clip.reverse)
    }));

  const tooLongReversed = [...videoClips, ...audioClips].find(
    clip => clip.reverse && clip.type === 'video' && clip.duration > MAX_REVERSE_SECONDS + 1e-6
  );
  if (tooLongReversed) {
    throw new Error(
      `Reverse is limited to ${MAX_REVERSE_SECONDS} s per video clip (the clip "${tooLongReversed.name || tooLongReversed.mediaPath}" ` +
      `is ${tooLongReversed.duration.toFixed(1)} s). Split it into shorter parts and reverse each one.`
    );
  }

  if (!videoClips.length) {
    throw new Error('The timeline has no video, image, or color clips to export.');
  }

  const totalDuration = Math.max(
    0.1,
    ...videoClips.map(clip => clip.start + clip.duration),
    ...audioClips.map(clip => clip.start + clip.duration)
  );

  const args = [
    '-y',
    '-f', 'lavfi',
    '-i',
    `color=c=black:s=${W}x${H}:r=${fps}:d=${totalDuration}`
  ];

  const videoInputIndexes = [];
  const audioInputIndexes = [];

  // Video i slikovni ulazi.
  for (const clip of videoClips) {
    const index = videoInputIndexes.length + 1;
    videoInputIndexes.push(index);

    if (clip.type === 'color') {
      args.push(
        '-f', 'lavfi',
        '-i', `color=c=${clip.color || 'black'}:s=${W}x${H}:r=${fps}:d=${clip.duration}`
      );
      continue;
    }

    const extension = path.extname(clip.mediaPath).toLowerCase();
    const stillImage = ['.png', '.jpg', '.jpeg', '.webp', '.bmp'].includes(extension);

    if (stillImage) {
      args.push(
        '-loop', '1',
        '-framerate', String(fps),
        '-t', String(clip.duration),
        '-i', clip.mediaPath
      );
    } else {
      args.push('-i', clip.mediaPath);
    }
  }

  // Audio ulazi.
  for (const clip of audioClips) {
    const index = 1 + videoClips.length + audioInputIndexes.length;
    audioInputIndexes.push(index);
    args.push('-i', clip.mediaPath);
  }

  const graph = [];

  // Početni crni kadar.
  let currentVideo = 'base';

  graph.push(
    `[0:v]setpts=PTS-STARTPTS,format=rgba[${currentVideo}]`
  );


  // Priprema svih video i slikovnih klipova.
  const preparedClips = videoClips.map((clip, i) => {
    const input = videoInputIndexes[i];
    const label = `prepared${i}`;

    const sourceSpan = clip.duration * (clip.speed || 1);
    // Klipovi sa transformacijom (crop, rotacija, flip, skala, pozicija) nemaju crne trake:
    // slika klipa se transformiše sama, pa se stavlja na providno platno (vidi kraj lanca).
    const transformed = (clip.type === 'video' || clip.type === 'image') && hasTransform(clip);
    const filters = [
      `trim=start=${clip.sourceIn}:duration=${sourceSpan}`,
      'setpts=PTS-STARTPTS',
      `scale=${W}:${H}:force_original_aspect_ratio=decrease`,
      ...(transformed ? [] : [`pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black`]),
      'setsar=1'
    ];
    // reverse ide posle scale/pad da bi u memoriji bili kadrovi izlazne rezolucije.
    if (clip.reverse) filters.push('reverse');
    if (isSpeedChanged(clip)) {
      filters.push(`setpts=(PTS-STARTPTS)/${clip.speed}`, `fps=${fps}`);
    }
    filters.push(`settb=1/${fps}`, 'setpts=PTS-STARTPTS');
    // When the source ends a fraction of a frame before the clip slot (a trim or split between two frames),
    // the last frame is held, otherwise the slot would end with one black frame at the cut.
    filters.push('tpad=stop_mode=clone:stop_duration=0.5', `trim=duration=${clip.duration}`, 'setpts=PTS-STARTPTS');

    const brightness = Math.max(-1, Math.min(1, Number(clip.brightness) || 0));
    const contrast = Math.max(0, Math.min(3, Number(clip.contrast) || 1));
    const saturation = Math.max(0, Math.min(3, Number(clip.saturation) || 1));
    const sharpen = Math.max(0, Math.min(5, Number(clip.sharpen) || 0));
    if (brightness !== 0 || contrast !== 1 || saturation !== 1) {
      filters.push(
        `eq=brightness=${brightness}:contrast=${contrast}:saturation=${saturation}`
      );
    }

    if (sharpen > 0) {
      filters.push(`unsharp=5:5:${sharpen.toFixed(2)}:5:5:0`);
    }
    if (Number(clip.grayscale) > 0) filters.push('hue=s=0');

    if (Number(clip.sepia) > 0) {
      filters.push(
        'colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131:0'
      );
    }

    const vignette = Math.max(0, Math.min(100, Number(clip.vignette) || 0));

    if (vignette > 0) {
      const angle = Math.PI * (0.12 + (vignette / 100) * 0.38);
      filters.push(`vignette=angle=${angle.toFixed(4)}`);
    }

    // Keep alpha available for keyed clips and existing fade controls.
    // Zadržavamo postojeće fade kontrole.
    filters.push('format=rgba');

    const fadeIn = Math.max(0, Math.min(clip.duration, Number(clip.fadeIn) || 0));
    const fadeOut = Math.max(0, Math.min(clip.duration, Number(clip.fadeOut) || 0));

    if (fadeIn > 0) {
      filters.push(`fade=t=in:st=0:d=${fadeIn}:alpha=1`);
    }

    if (fadeOut > 0) {
      filters.push(
        `fade=t=out:st=${Math.max(0, clip.duration - fadeOut)}:d=${fadeOut}:alpha=1`
      );
    }

    if (transformed) {
      const tf = ffmpegContentFilters(clip, W, H);
      filters.push('format=rgba', ...tf.filters);
      graph.push(`[${input}:v]${filters.join(',')}[tcontent${i}]`);
      graph.push(
        `color=c=black@0:s=${W}x${H}:r=${fps}:d=${(clip.duration + 1).toFixed(3)},format=rgba[tcanvas${i}]`
      );
      graph.push(
        `[tcanvas${i}][tcontent${i}]overlay=` +
        `x='(main_w-overlay_w)/2+${tf.dx}':y='(main_h-overlay_h)/2+${tf.dy}':` +
        `eof_action=repeat:format=auto,format=yuva444p,fps=${fps},trim=duration=${clip.duration},setpts=PTS-STARTPTS[${label}]`
      );
    } else {
      filters.push('format=yuv444p');
      filters.push(`fps=${fps}`);

      graph.push(`[${input}:v]${filters.join(',')}[${label}]`);
    }

    return {
      ...clip,
      label,
      end: clip.start + clip.duration
    };
  });

  // Grupisanje klipova po video-trakama.
  const trackGroups = new Map();

  for (const clip of preparedClips) {
    if (!trackGroups.has(clip.trackId)) {
      trackGroups.set(clip.trackId, []);
    }
    trackGroups.get(clip.trackId).push(clip);
  }

  const renderItems = [];
  let transitionIndex = 0;

  // Pravi Crossfade i Dissolve između susednih klipova iste trake.
  for (const trackItems of trackGroups.values()) {
    trackItems.sort((a, b) => a.start - b.start);

    const sequence = [];

    for (const item of trackItems) {
      const previous = sequence[sequence.length - 1];

      const isTransition =
        item.transition === 'crossfade' ||
        item.transition === 'dissolve';

      const overlap = previous
        ? Math.min(previous.end, item.end) - item.start
        : 0;

      // Drugi klip mora da traje barem do kraja prvog.
      if (
        previous &&
        isTransition &&
        overlap > 0.01 &&
        item.end >= previous.end - 0.01
      ) {
        const offset = item.start - previous.start;
        const transitionLabel = `transition${transitionIndex++}`;
        const transitionType =
          item.transition === 'dissolve' ? 'dissolve' : 'fade';

        graph.push(`[${previous.label}]format=yuv444p[${previous.label}_x]`);
        graph.push(`[${item.label}]format=yuv444p[${item.label}_x]`);
        graph.push(
          `[${previous.label}_x][${item.label}_x]` +
          `xfade=transition=${transitionType}:` +
          `duration=${overlap.toFixed(6)}:` +
          `offset=${offset.toFixed(6)},` +
          `format=yuv444p[${transitionLabel}]`
        );

        sequence[sequence.length - 1] = {
          ...previous,
          label: transitionLabel,
          duration: offset + item.duration,
          end: item.end
        };
      } else {
        sequence.push(item);
      }
    }

    renderItems.push(...sequence);
  }

  // Komponovanje svih traka preko početne crne pozadine.
  renderItems.sort((a, b) =>
    a.trackId - b.trackId || a.start - b.start
  );

  currentVideo = 'base';

  renderItems.forEach((item, i) => {
    const positioned = `positioned${i}`;
    const composite = `composite${i}`;

    graph.push(
      `[${item.label}]format=rgba,` +
      `setpts=PTS+${item.start}/TB[${positioned}]`
    );

    graph.push(
      `[${currentVideo}][${positioned}]overlay=` +
      `x=0:y=0:eof_action=pass:shortest=0:format=auto:` +
      `enable='between(t,${item.start},${item.end})'[${composite}]`
    );

    currentVideo = composite;
  });

  // TEXT TITLE OVERLAYS — render iznad svih video-traka.
  const titleClips = allClips
    .filter(clip =>
      clip.type === 'text' &&
      String(clip.text ?? '').length > 0 &&
      Number(clip.duration) > 0
    )
    .map(clip => ({
      ...clip,
      start: Math.max(0, Number(clip.start) || 0),
      duration: Math.max(0.05, Number(clip.duration) || 0.05)
    }))
    .sort((a, b) =>
      (Number(a.trackId) || 0) - (Number(b.trackId) || 0) ||
      a.start - b.start
    );

  let titleTempDir = null;

  if (titleClips.length) {
    titleTempDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'veggix-titles-')
    );

    const escapeFilterPath = value =>
      String(value).replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'");

    const safeColor = (value, fallback) =>
      /^#[0-9a-f]{6}$/i.test(String(value || ''))
        ? String(value).slice(1)
        : fallback;

    titleClips.forEach((clip, i) => {
      const textFile = path.join(titleTempDir, `title-${i}.txt`);
      fs.writeFileSync(textFile, String(clip.text ?? ''), 'utf8');

      const family = String(clip.fontFamily || 'DejaVu Sans')
        .replace(/[\r\n]/g, ' ')
        .slice(0, 100);

      let fontFile = '';

      try {
        fontFile = execFileSync(
          'fc-match',
          ['-f', '%{file}', `${family}:style=${clip.bold ? 'Bold' : 'Regular'}`],
          { encoding: 'utf8', timeout: 3000 }
        ).trim();
      } catch {}

      if (!fontFile || !fs.existsSync(fontFile)) {
        fontFile = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf';
      }

      const fontSize = Math.max(8, Math.min(500, Number(clip.fontSize) || 64));
      const xPercent = Math.max(0, Math.min(100, Number(clip.textX ?? 50)));
      const yPercent = Math.max(0, Math.min(100, Number(clip.textY ?? 50)));
      const align = ['left', 'center', 'right'].includes(clip.textAlign)
        ? clip.textAlign
        : 'center';

      // Keyframe-ovi pozicije i providnosti (linearno između tačaka); bez njih važe klizači.
      const xExpr = hasTextKeyframes(clip, 'positionX')
        ? textKeyframeExpression(clip, 'positionX', xPercent, 0, 100)
        : String(xPercent);
      const yExpr = hasTextKeyframes(clip, 'positionY')
        ? textKeyframeExpression(clip, 'positionY', yPercent, 0, 100)
        : String(yPercent);

      const x = align === 'left'
        ? `w*(${xExpr})/100`
        : align === 'right'
          ? `w*(${xExpr})/100-text_w`
          : `w*(${xExpr})/100-text_w/2`;

      const y = `h*(${yExpr})/100-text_h/2`;

      const fadeIn = Math.min(
        clip.duration,
        Math.max(0, Number(clip.fadeIn) || 0)
      );

      const fadeOut = Math.min(
        clip.duration,
        Math.max(0, Number(clip.fadeOut) || 0)
      );

      const end = clip.start + clip.duration;
      let alpha = '1';

      if (fadeIn > 0 && fadeOut > 0) {
        alpha =
          `min(1,max(0,min((t-${clip.start})/${fadeIn},(${end}-t)/${fadeOut})))`;
      } else if (fadeIn > 0) {
        alpha = `min(1,max(0,(t-${clip.start})/${fadeIn}))`;
      } else if (fadeOut > 0) {
        alpha = `min(1,max(0,(${end}-t)/${fadeOut}))`;
      }

      if (hasTextKeyframes(clip, 'opacity')) {
        alpha = `(${alpha})*(${textKeyframeExpression(clip, 'opacity', 1, 0, 1)})`;
      }

      // FFmpeg expression commas moraju biti escape-ovane.
      const escapeCommas = value => value.replace(/,/g, '\\,');
      alpha = escapeCommas(alpha);

      const options = [
        `fontfile='${escapeFilterPath(fontFile)}'`,
        `textfile='${escapeFilterPath(textFile)}'`,
        `fontsize=${fontSize}`,
        `fontcolor=0x${safeColor(clip.fontColor, 'ffffff')}`,
        `x='${escapeCommas(x)}'`,
        `y='${escapeCommas(y)}'`,
        `alpha='${alpha}'`,
        `enable='between(t,${clip.start},${end})'`,
        `borderw=${Math.max(0, Math.min(20, Number(clip.outlineWidth) || 0))}`,
        `bordercolor=0x${safeColor(clip.outlineColor, '000000')}`
      ];

      if (clip.shadow) {
        options.push(
          'shadowx=2',
          'shadowy=2',
          'shadowcolor=black@0.9'
        );
      }

      if (clip.background) {
        options.push(
          'box=1',
          `boxcolor=0x${safeColor(clip.backgroundColor, '000000')}@1`,
          `boxborderw=${Math.round(fontSize * 0.18)}|${Math.round(fontSize * 0.3)}`
        );
      }

      const output = `titleOverlay${i}`;

      graph.push(
        `[${currentVideo}]drawtext=${options.join(':')}[${output}]`
      );

      currentVideo = output;
    });
  }

  graph.push(`[${currentVideo}]format=yuv420p[vout]`);


  // Audio obrada i miksovanje.
  const audioLabels = [];

  // Originalni zvuk video-klipova.
  for (let i = 0; i < videoClips.length; i++) {
    const clip = videoClips[i];

    if (clip.type !== 'video') continue;

    const hasAudio = await probeAudioStream(clip.mediaPath);
    if (!hasAudio) continue;

    const input = videoInputIndexes[i];
    const label = `nativeAudio${i}`;

    const volumeValue = Number(clip.volume);
    const volume = Number.isFinite(volumeValue)
      ? Math.max(0, Math.min(2, volumeValue))
      : 1;

    const delay = Math.round(clip.start * 1000);

    const filters = [
      `atrim=start=${clip.sourceIn}:duration=${clip.duration * (clip.speed || 1)}`,
      'asetpts=PTS-STARTPTS',
      ...audioSpeedFilters(clip),
      `volume=${volume}`
    ];

    const fadeIn = Math.max(
      0,
      Math.min(clip.duration, Number(clip.audioFadeIn) || 0)
    );

    const fadeOut = Math.max(
      0,
      Math.min(clip.duration, Number(clip.audioFadeOut) || 0)
    );

    if (fadeIn > 0) {
      filters.push(`afade=t=in:st=0:d=${fadeIn}`);
    }

    if (fadeOut > 0) {
      filters.push(
        `afade=t=out:st=${Math.max(0, clip.duration - fadeOut)}:d=${fadeOut}`
      );
    }

    filters.push(`adelay=${delay}|${delay}`);

    graph.push(`[${input}:a:0]${filters.join(',')}[${label}]`);
    audioLabels.push(`[${label}]`);
  }

  // Posebni audio-klipovi sa audio-traka.
  audioClips.forEach((clip, i) => {
    const input = audioInputIndexes[i];
    const label = `audio${i}`;

    const volumeValue = Number(clip.volume);
    const volume = Number.isFinite(volumeValue)
      ? Math.max(0, Math.min(2, volumeValue))
      : 1;

    const delay = Math.round(clip.start * 1000);

    const filters = [
      `atrim=start=${clip.sourceIn}:duration=${clip.duration * (clip.speed || 1)}`,
      'asetpts=PTS-STARTPTS',
      ...audioSpeedFilters(clip),
      `volume=${volume}`
    ];

    const fadeIn = Math.max(0, Math.min(clip.duration, Number(clip.audioFadeIn ?? clip.fadeIn) || 0));
    const fadeOut = Math.max(0, Math.min(clip.duration, Number(clip.audioFadeOut ?? clip.fadeOut) || 0));

    if (fadeIn > 0) {
      filters.push(`afade=t=in:st=0:d=${fadeIn}`);
    }

    if (fadeOut > 0) {
      filters.push(
        `afade=t=out:st=${Math.max(0, clip.duration - fadeOut)}:d=${fadeOut}`
      );
    }

    filters.push(`adelay=${delay}|${delay}`);

    graph.push(`[${input}:a:0]${filters.join(',')}[${label}]`);
    audioLabels.push(`[${label}]`);
  });

  if (audioLabels.length) {
    graph.push(
      `${audioLabels.join('')}amix=inputs=${audioLabels.length}:` +
      `duration=longest:dropout_transition=2[aout]`
    );
  }

  args.push(
    '-filter_complex',
    graph.join(';'),
    '-map', '[vout]'
  );

  if (audioLabels.length) {
    args.push('-map', '[aout]');
  }

  args.push('-r', String(fps), '-t', String(totalDuration));
  logger.info(`FFmpeg export, clips: ${describeClips(options.clips)}`);
  logger.info(`FFmpeg filter graph: ${graph.join(';').slice(0, 6000)}`);

  const extension = path.extname(outputPath).toLowerCase();

  if (extension === '.webm') {
    args.push(
      '-c:v', 'libvpx-vp9',
      '-crf', '32',
      '-b:v', '0'
    );

    if (audioLabels.length) {
      args.push('-c:a', 'libopus');
    }
  } else {
    args.push(
      '-c:v', 'libx264',
      '-preset', 'medium',
      '-crf', String(Math.min(35, Math.max(14, Math.round(Number(options.crf) || 20)))),
      '-pix_fmt', 'yuv420p'
    );

    if (extension === '.mp4') {
      args.push('-movflags', '+faststart');
    }

    if (audioLabels.length) {
      args.push('-c:a', 'aac', '-b:a', '192k');
    }
  }

  args.push(outputPath);

  // Privremena dijagnostika FFmpeg filter grafa.
  fs.writeFileSync(
    '/tmp/veggix-filter-graph.txt',
    graph.join(';\\n') + '\\n\\nARGS:\\n' + JSON.stringify(args, null, 2)
  );

  const cleanupTitleFiles = () => {
    if (titleTempDir) {
      try { fs.rmSync(titleTempDir, { recursive: true, force: true }); } catch {}
      titleTempDir = null;
    }
  };

  return await new Promise((resolve, reject) => {
    const process = spawn('ffmpeg', args);
    activeRender = process;

    let errorOutput = '';

    process.stderr.on('data', chunk => {
      const data = chunk.toString();
      errorOutput += data;

      const matches = errorOutput.match(/time=(\d{2}:\d{2}:\d{2}\.\d+)/g);

      if (matches && win && !win.isDestroyed()) {
        win.webContents.send(progressChannel, {
          time: matches[matches.length - 1]
        });
      }

      if (errorOutput.length > 16000) {
        errorOutput = errorOutput.slice(-8000);
      }
    });

    process.on('error', error => {
      activeRender = null;
      cleanupTitleFiles();
      reject(new Error(
        `Unable to start FFmpeg: ${error.message}. ` +
        'Proveri instalaciju komandom: sudo apt install ffmpeg'
      ));
    });

    process.on('close', code => {
      activeRender = null;
      cleanupTitleFiles();

      if (code === 0) {
        resolve({ success: true, outputPath });
      } else {
        reject(new Error(
          errorOutput.slice(-2500) ||
          `FFmpeg exited with code ${code}`
        ));
      }
    });
  });
}

// --------------------------------------------------
// EXPORT PRESETS: audio only and animated GIF (video presets reuse the normal renderers)
// --------------------------------------------------

function secondsOf(timeText) {
  const m = String(timeText).match(/(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
}

// Pokreće jedan FFmpeg posao; deli activeRender sa ostalim izvozima, pa radi i "Stop render".
function runRenderJob(args, { progressChannel, totalSeconds = 0 }) {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args);
    activeRender = proc;
    let errorOutput = '';

    proc.stderr.on('data', chunk => {
      errorOutput = (errorOutput + chunk).slice(-16000);
      const times = errorOutput.match(/time=(\d{2}:\d{2}:\d{2}\.\d+)/g);
      if (times && win && !win.isDestroyed()) {
        const time = times[times.length - 1].slice(5);
        const payload = { time };
        if (totalSeconds > 0) payload.percent = Math.min(99, Math.round(secondsOf(time) / totalSeconds * 100));
        win.webContents.send(progressChannel, payload);
      }
    });
    proc.on('error', error => {
      if (activeRender === proc) activeRender = null;
      reject(new Error(`Unable to start FFmpeg: ${error.message}. Proveri instalaciju komandom: sudo apt install ffmpeg`));
    });
    proc.on('close', code => {
      if (activeRender === proc) activeRender = null;
      if (code === 0) resolve();
      else reject(new Error(errorOutput.slice(-2500) || `FFmpeg exited with code ${code}`));
    });
  });
}

async function executeAudioRender(options, progressChannel) {
  if (activeRender) throw new Error('Render is already running.');
  if (!options.outputPath) throw new Error('No output location was selected.');

  const videoAudio = new Map();
  for (const clip of Array.isArray(options.clips) ? options.clips : []) {
    if (clip && clip.type === 'video' && clip.mediaPath && !videoAudio.has(clip.mediaPath) && fs.existsSync(clip.mediaPath)) {
      videoAudio.set(clip.mediaPath, await probeAudioStream(clip.mediaPath));
    }
  }

  const job = buildAudioExport(options, file => videoAudio.get(file) === true, file => fs.existsSync(file));
  logger.info(`Audio export: ${job.sourceCount} source(s), ${job.total.toFixed(2)} s -> ${options.outputPath}`);
  logger.info(`Audio filter graph: ${job.graph.join(';').slice(0, 4000)}`);

  try { fs.rmSync(options.outputPath, { force: true }); } catch {}
  await runRenderJob(job.args, { progressChannel, totalSeconds: job.total });
  return { success: true, outputPath: options.outputPath, renderer: 'ffmpeg', warnings: [] };
}

async function executeGifRender(options, progressChannel) {
  if (activeRender) throw new Error('Render is already running.');
  const outputPath = options.outputPath;
  if (!outputPath) throw new Error('No output location was selected.');
  if (path.extname(outputPath).toLowerCase() !== '.gif') {
    throw new Error('GIF export needs an output file ending in .gif.');
  }

  const total = visualTimelineEnd(options.clips);
  if (total > GIF_MAX_SECONDS + 1e-6) {
    throw new Error(
      `GIF export is limited to ${GIF_MAX_SECONDS} seconds (the timeline is ${total.toFixed(1)} s). ` +
      'Shorten the timeline or export a video instead.'
    );
  }

  // 1) Video u veličini GIF-a (brzo, jer je rezolucija mala), 2) pretvaranje sa optimalnom paletom boja.
  const temp = path.join(os.tmpdir(), `veggix-gif-${process.pid}-${Date.now()}.mp4`);
  try {
    await executeRender({ ...options, outputPath: temp, renderer: 'ffmpeg', crf: 18 }, progressChannel);
    logger.info(`GIF export: intermediate ready, converting at ${clampGifFps(options.gifFps)} fps -> ${outputPath}`);
    try { fs.rmSync(outputPath, { force: true }); } catch {}
    await runRenderJob(buildGifArgs(temp, outputPath, options.gifFps, total), { progressChannel, totalSeconds: total });
  } finally {
    try { fs.rmSync(temp, { force: true }); } catch {}
  }
  return { success: true, outputPath, renderer: 'ffmpeg', warnings: [] };
}

ipcMain.handle('render:start', async (_event, options) => {
  if (options && options.mode === 'audio') {
    return executeAudioRender(options, 'render:progress');
  }
  if (options && options.mode === 'gif') {
    return executeGifRender(options, 'render:progress');
  }
  if (options && options.renderer === 'mlt') {
    return executeMltRender(options, 'render:progress');
  }
  return executeRender(options, 'render:progress');
});

const previewRenderFiles = new Set();

ipcMain.handle('render:preview', async (_event, options) => {
  const outputPath = path.join(
    app.getPath('temp'),
    `veggix-preview-${process.pid}-${Date.now()}.mp4`
  );

  // Optional range: render only this part of the timeline (seconds on the timeline).
  let clips = options.clips;
  const range = options.range;
  if (range && Number.isFinite(Number(range.start)) && Number.isFinite(Number(range.end))) {
    clips = trimClipsToRange(options.clips, Number(range.start), Number(range.end));
    if (!clips.length) throw new Error('There are no clips inside the selected range.');
  }

  const result = await executeRender(
    { ...options, clips, outputPath },
    'render:preview:progress'
  );

  previewRenderFiles.add(outputPath);

  return {
    ...result,
    url: require('url').pathToFileURL(outputPath).href
  };
});

app.on('will-quit', () => {
  for (const file of previewRenderFiles) {
    try {
      fs.rmSync(file, { force: true });
    } catch {}
  }
  previewRenderFiles.clear();
});


ipcMain.handle('render:choose-path', async (_e, suggestedName) => {
  const extension = path.extname(String(suggestedName)).toLowerCase();

  const filterByExtension = {
    '.webm': { name: 'WebM video', extensions: ['webm'] },
    '.mkv': { name: 'Matroska video', extensions: ['mkv'] },
    '.mp3': { name: 'MP3 audio', extensions: ['mp3'] },
    '.m4a': { name: 'M4A audio', extensions: ['m4a'] },
    '.wav': { name: 'WAV audio', extensions: ['wav'] },
    '.flac': { name: 'FLAC audio', extensions: ['flac'] },
    '.gif': { name: 'Animated GIF', extensions: ['gif'] }
  };
  const filters = [filterByExtension[extension] || { name: 'MP4 video', extensions: ['mp4'] }];

  const result = await dialog.showSaveDialog(win, {
    defaultPath: suggestedName,
    filters
  });

  return result.canceled
    ? null
    : { filePath: result.filePath };
});
