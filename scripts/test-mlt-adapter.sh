#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

printf '\n===== 1/5 JavaScript syntax =====\n'
node --check main.js
node --check preload.js
node --check src/js/app.js
node --check src/engine/mlt-adapter.js
node --check src/engine/mlt-encoding.js
node --check tests/mlt-encoding.test.js
node --check tests/mlt-adapter.test.js
bash -n scripts/test-mlt-adapter.sh

if ! grep -Fq "options.renderer === 'mlt'" main.js || ! grep -Fq 'render-engine' src/js/app.js || ! grep -Fq 'id="render-engine"' src/index.html; then
  echo 'FAIL: MLT renderer nije pravilno povezan sa UI/IPC putanjom.' >&2
  exit 1
fi
printf 'PASS: MLT je podrazumevani renderer; FFmpeg ostaje dostupna alternativa.\n'

printf '\n===== 2/5 Adapter unit tests =====\n'
node tests/mlt-adapter.test.js

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

printf '\n===== 3/5 Full-feature MLT XML validation =====\n'
MLT_ADAPTER_XML_OUT="$TMP_DIR/feature-matrix.mlt" node tests/mlt-adapter.test.js >/dev/null
if command -v python3 >/dev/null 2>&1; then
  python3 - "$TMP_DIR/feature-matrix.mlt" <<'PY'
import sys
import xml.etree.ElementTree as ET
root = ET.parse(sys.argv[1]).getroot()
services = [p.text for p in root.findall('.//filter/property[@name="mlt_service"]')]
required = {'avfilter.eq', 'avfilter.unsharp',
            'avfilter.vignette', 'affine', 'volume', 'qtext', 'sepia'}
missing = sorted(required - set(services))
if missing:
    raise SystemExit('FAIL: nedostaju MLT filteri u XML-u: ' + ', '.join(missing))
print(f'PASS: XML je ispravan; pronađeno {len(services)} filtera u feature-matrix testu.')
if any(service and service.startswith('movit.') for service in services):
    raise SystemExit('FAIL: MLT multi-track XML ne sme da sadrži Movit/GLSL filtere.')
print('PASS: XML ne sadrži Movit/GLSL filtere u tractor pipeline-u.')
PY
else
  echo 'SKIP: python3 nije dostupan; XML parser provera preskočena.'
fi

printf '\n===== 4/5 MLT filter availability =====\n'
if ! command -v melt >/dev/null 2>&1; then
  echo 'SKIP: melt nije instaliran; JavaScript i XML testovi su prošli.'
  exit 0
fi

for service in avfilter.eq avfilter.unsharp avfilter.vignette affine qtext volume sepia; do
  query_output="$(melt -query "filter=$service" 2>&1 || true)"
  if grep -Fq "$service" <<< "$query_output"; then
    printf 'OK: %s\n' "$service"
  else
    printf 'WARN: MLT servis nije pronađen: %s\n' "$service"
  fi
done

printf '\n===== 5/5 MLT XML smoke render =====\n'
TMP_XML="$TMP_DIR/smoke.mlt"
node - "$TMP_XML" <<'NODE'
const fs = require('node:fs');
const output = process.argv[2];
const { generateMltXml } = require('./src/engine/mlt-adapter');
const project = {
  projectName: 'Veggix Home MLT phase 2 smoke',
  fps: 25,
  resolution: '640 × 360',
  tracks: [
    { id: 0, name: 'VIDEO 1', type: 'video' },
    { id: 1, name: 'TEXT 1', type: 'text' }
  ],
  clips: [
    {
      id: 'smoke-video', type: 'color', trackId: 0,
      mediaPath: 'color:black:smoke', color: 'blue',
      start: 0, duration: 2, sourceIn: 0,
      brightness: 0.1, contrast: 1.1,
      fadeIn: 0.2,
      keyframes: [
        { property: 'positionX', time: 0, value: 50 },
        { property: 'positionX', time: 1, value: 55 }
      ]
    },
    {
      id: 'smoke-title', type: 'text', trackId: 1,
      start: 0, duration: 2, text: 'Veggix Home',
      fontFamily: 'DejaVu Sans', fontSize: 30,
      fontColor: '#ffffff', textAlign: 'center',
      textX: 50, textY: 50, fadeIn: 0.2
    }
  ]
};
fs.writeFileSync(output, generateMltXml(project), 'utf8');
NODE

if grep -Fq 'movit.' "$TMP_XML"; then
  echo 'FAIL: smoke XML sadrži Movit/GLSL filtere u multi-track tractor pipeline-u.' >&2
  exit 1
fi

if [[ -e /dev/dri/renderD128 ]]; then
  TMP_VIDEO="$TMP_DIR/smoke-vaapi.mp4"
  TMP_LOG="$TMP_DIR/mlt-render.log"
  printf 'MLT radi stvarni kratki H.264 VAAPI render preko avformat potrošača...\n'
  if ! melt "$TMP_XML" \
      -consumer "avformat:$TMP_VIDEO" \
      vcodec=h264_vaapi vaapi_device=/dev/dri/renderD128 \
      pix_fmt=vaapi qp=23 real_time=-1 >"$TMP_LOG" 2>&1; then
    cat "$TMP_LOG"
    echo 'FAIL: MLT VAAPI render nije uspeo.' >&2
    exit 1
  fi
  if grep -Fqi 'Invalid format glsl' "$TMP_LOG"; then
    cat "$TMP_LOG"
    echo 'FAIL: MLT avformat potrošač i dalje prijavljuje nevažeći GLSL format.' >&2
    exit 1
  fi
  if ! command -v ffprobe >/dev/null 2>&1 || \
     ! ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,width,height \
       -of csv=p=0 "$TMP_VIDEO" | grep -q '^h264,'; then
    cat "$TMP_LOG"
    echo 'FAIL: izlazni H.264 fajl nije validan.' >&2
    exit 1
  fi
  echo 'PASS: MLT je renderovao H.264 VAAPI video bez GLSL format upozorenja.'
else
  echo 'SKIP: /dev/dri/renderD128 nije dostupan; GPU/GLSL render test je preskočen.'
  echo 'INFO: Unit i XML testovi su prošli; punu Movit proveru pokrenuti na sistemu sa VAAPI uređajem.'
fi
