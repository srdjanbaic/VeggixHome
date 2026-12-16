const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

let win;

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
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (!BrowserWindow.getAllWindows().length) createWindow();
  });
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

  fs.writeFileSync(result.filePath, JSON.stringify(data, null, 2), 'utf8');
  return result.filePath;
});

ipcMain.handle('project:open', async () => {
  const result = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [{ name: 'Veggix Project', extensions: ['vgx', 'json'] }]
  });

  if (result.canceled || !result.filePaths[0]) return null;

  return JSON.parse(fs.readFileSync(result.filePaths[0], 'utf8'));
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

// --------------------------------------------------
// VIDEO RENDERING
// --------------------------------------------------

let activeRender = null;

ipcMain.handle('render:cancel', async () => {
  if (!activeRender) return false;

  activeRender.kill('SIGTERM');
  activeRender = null;
  return true;
});

ipcMain.handle('render:start', async (event, options) => {
  if (activeRender) {
    throw new Error('Render is already running.');
  }

  const outputPath = options.outputPath;

  if (!outputPath) {
    throw new Error('Nije izabrana lokacija za izvoz.');
  }

  const fps = Math.max(1, Math.min(120, Number(options.fps) || 25));

  const [requestedWidth, requestedHeight] =
    String(options.resolution || '1920 × 1080')
      .split(/[×x]/)
      .map(value => parseInt(value.trim(), 10));

  const W = Number.isFinite(requestedWidth) ? requestedWidth : 1920;
  const H = Number.isFinite(requestedHeight) ? requestedHeight : 1080;

  const allClips = Array.isArray(options.clips) ? options.clips : [];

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
      trackId: Number(clip.trackId) || 0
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
      sourceIn: Math.max(0, Number(clip.sourceIn) || 0)
    }));

  if (!videoClips.length) {
    throw new Error('Timeline nema video, slike ili Color klipove za izvoz.');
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

    const filters = [
      `trim=start=${clip.sourceIn}:duration=${clip.duration}`,
      'setpts=PTS-STARTPTS',
      `scale=${W}:${H}:force_original_aspect_ratio=decrease`,
      `pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black`,
      'setsar=1',
      `settb=1/${fps}`,
      'setpts=PTS-STARTPTS'
    ];

    const brightness = Math.max(-1, Math.min(1, Number(clip.brightness) || 0));
    const contrast = Math.max(0, Math.min(3, Number(clip.contrast) || 1));
    const saturation = Math.max(0, Math.min(3, Number(clip.saturation) || 1));
    const blur = Math.max(0, Math.min(20, Number(clip.blur) || 0));

    if (brightness !== 0 || contrast !== 1 || saturation !== 1) {
      filters.push(
        `eq=brightness=${brightness}:contrast=${contrast}:saturation=${saturation}`
      );
    }

    if (blur > 0) filters.push(`gblur=sigma=${blur}`);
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

    // Xfade zahteva identičan format oba ulaza.
    filters.push('format=yuv444p');
    filters.push(`fps=${fps}`);

    graph.push(`[${input}:v]${filters.join(',')}[${label}]`);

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

        graph.push(
          `[${previous.label}][${item.label}]` +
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
      `atrim=start=${clip.sourceIn}:duration=${clip.duration}`,
      'asetpts=PTS-STARTPTS',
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
      `atrim=start=${clip.sourceIn}:duration=${clip.duration}`,
      'asetpts=PTS-STARTPTS',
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
      '-crf', '20',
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

  return await new Promise((resolve, reject) => {
    const process = spawn('ffmpeg', args);
    activeRender = process;

    let errorOutput = '';

    process.stderr.on('data', chunk => {
      const data = chunk.toString();
      errorOutput += data;

      const matches = errorOutput.match(/time=(\d{2}:\d{2}:\d{2}\.\d+)/g);

      if (matches && win && !win.isDestroyed()) {
        win.webContents.send('render:progress', {
          time: matches[matches.length - 1]
        });
      }

      if (errorOutput.length > 16000) {
        errorOutput = errorOutput.slice(-8000);
      }
    });

    process.on('error', error => {
      activeRender = null;
      reject(new Error(
        `FFmpeg nije moguće pokrenuti: ${error.message}. ` +
        'Proveri instalaciju komandom: sudo apt install ffmpeg'
      ));
    });

    process.on('close', code => {
      activeRender = null;

      if (code === 0) {
        resolve({ success: true, outputPath });
      } else {
        reject(new Error(
          errorOutput.slice(-2500) ||
          `FFmpeg je završio sa kodom ${code}`
        ));
      }
    });
  });
});

ipcMain.handle('render:choose-path', async (_e, suggestedName) => {
  const extension = path.extname(String(suggestedName)).toLowerCase();

  const filters = extension === '.webm'
    ? [{ name: 'WebM video', extensions: ['webm'] }]
    : extension === '.mkv'
      ? [{ name: 'Matroska video', extensions: ['mkv'] }]
      : [{ name: 'MP4 video', extensions: ['mp4'] }];

  const result = await dialog.showSaveDialog(win, {
    defaultPath: suggestedName,
    filters
  });

  return result.canceled
    ? null
    : { filePath: result.filePath };
});
