import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const EXT_ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(EXT_ROOT, 'src');
const DIST_DIR = path.join(EXT_ROOT, 'dist');
const REPO_ROOT = path.resolve(EXT_ROOT, '..', '..');

const require = createRequire(import.meta.url);

function loadEsbuild() {
  const candidates = [
    path.join(EXT_ROOT, 'node_modules', 'esbuild'),
    path.join(REPO_ROOT, 'node_modules', 'esbuild'),
    'esbuild',
  ];
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch {
      // Try next candidate
    }
  }
  throw new Error(
    'esbuild could not be located. Install dependencies at the repo root (`npm install`) or inside `extensions/browser`.',
  );
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Renders a minimal solid/badge PNG icon using Node's built-in zlib so Chrome
 * and Firefox manifests always ship valid 16/48/128 PNG icons without binaries.
 */
function createCodePulseIconPng(size) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = 1 + size * 4;
  const raw = Buffer.alloc(stride * size);
  const center = (size - 1) / 2;
  const outerRadius = size * 0.45;
  const innerRadius = size * 0.24;

  for (let y = 0; y < size; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      const dx = x - center;
      const dy = y - center;
      const dist = Math.hypot(dx, dy);

      if (dist <= innerRadius) {
        // Light indigo pulse core
        raw[px] = 224;
        raw[px + 1] = 231;
        raw[px + 2] = 255;
        raw[px + 3] = 255;
      } else if (dist <= outerRadius) {
        // CodePulse indigo circle (#6366f1)
        raw[px] = 99;
        raw[px + 1] = 102;
        raw[px + 2] = 241;
        raw[px + 3] = 255;
      } else {
        // Transparent background
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
      }
    }
  }

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createManifest(target) {
  const common = {
    manifest_version: 3,
    name: 'CodePulse for GitHub',
    version: '1.0.0',
    description:
      'Displays a compact CodePulse standing card (score, rank, streak, commits) on GitHub user profile pages.',
    icons: {
      16: 'icons/icon16.png',
      48: 'icons/icon48.png',
      128: 'icons/icon128.png',
    },
    permissions: ['storage'],
    host_permissions: [
      'https://code-pulse-three.vercel.app/*',
      'http://localhost:3000/*',
      'http://localhost:3001/*',
    ],
    content_scripts: [
      {
        matches: ['https://github.com/*'],
        js: ['content.js'],
        run_at: 'document_idle',
      },
    ],
    action: {
      default_title: 'CodePulse for GitHub',
      default_popup: 'popup.html',
      default_icon: {
        16: 'icons/icon16.png',
        48: 'icons/icon48.png',
      },
    },
    options_ui: {
      page: 'options.html',
      open_in_tab: false,
    },
  };

  if (target === 'firefox') {
    return {
      ...common,
      background: {
        scripts: ['background.js'],
      },
      browser_specific_settings: {
        gecko: {
          id: 'codepulse-overlay@codepulse.dev',
          strict_min_version: '109.0',
          data_collection_permissions: {
            required: ['none'],
          },
        },
      },
    };
  }

  return {
    ...common,
    background: {
      service_worker: 'background.js',
    },
  };
}

async function buildTarget(esbuild, target) {
  const outDir = path.join(DIST_DIR, target);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(outDir, 'icons'), { recursive: true });

  await esbuild.build({
    entryPoints: [
      path.join(SRC_DIR, 'background.ts'),
      path.join(SRC_DIR, 'content.ts'),
      path.join(SRC_DIR, 'options.ts'),
      path.join(SRC_DIR, 'popup.ts'),
    ],
    outdir: outDir,
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: target === 'firefox' ? ['firefox109'] : ['chrome114'],
    logLevel: 'silent',
  });

  for (const staticFile of ['options.html', 'options.css', 'popup.html']) {
    fs.copyFileSync(
      path.join(SRC_DIR, staticFile),
      path.join(outDir, staticFile),
    );
  }

  for (const size of [16, 48, 128]) {
    fs.writeFileSync(
      path.join(outDir, 'icons', `icon${size}.png`),
      createCodePulseIconPng(size),
    );
  }

  fs.writeFileSync(
    path.join(outDir, 'manifest.json'),
    JSON.stringify(createManifest(target), null, 2) + '\n',
    'utf-8',
  );
}

async function main() {
  const arg = (process.argv[2] || 'all').toLowerCase();
  const targets =
    arg === 'chrome' || arg === 'firefox' ? [arg] : ['chrome', 'firefox'];

  const esbuild = loadEsbuild();
  for (const target of targets) {
    await buildTarget(esbuild, target);
  }
  console.log(
    `Built CodePulse browser extension targets: ${targets.join(', ')} -> ${DIST_DIR}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
