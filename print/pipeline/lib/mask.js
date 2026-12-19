// Portrait background mask (white = sitter), replacing rembg's Python step with the same U²-Net ONNX
// models (and ISNet) run through onnxruntime-web (WASM) in Node. Pre- and post-processing follow rembg's u2net
// sessions: Lanczos to the model's square size, scale by max pixel, the model's mean/std, min-max normalized output, Lanczos
// back to the source size.
//
// Models are not committed (176 MB each). They download once from rembg's GitHub release into
// $QRCODA_MODELS, else $U2NET_HOME (rembg's own cache, so an existing download is reused), else ~/.u2net.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import * as ort from 'onnxruntime-web';

const IMAGENET = { size: 320, mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225] };
export const MODELS = {
  u2net_human_seg: { sha256: '01eb6a29a5c4d8edb30b56adad9bb3a2a0535338e480724a213e0acfd2d1c73c', ...IMAGENET },
  u2net: { sha256: '8d10d2f3bb75ae3b6d527c77944fc5e7dcd94b29809d47a739a7a728a912b491', ...IMAGENET },
  'isnet-general-use': { sha256: '60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a', size: 1024, mean: [0.5, 0.5, 0.5], std: [1, 1, 1] },
};
const RELEASE = 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/';

export function modelDir() {
  return process.env.QRCODA_MODELS || process.env.U2NET_HOME || path.join(os.homedir(), '.u2net');
}

async function modelFile(name) {
  if (!(name in MODELS)) throw new Error(`unknown mask model ${name}; use one of ${Object.keys(MODELS).join(', ')}`);
  const file = path.join(modelDir(), name + '.onnx');
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    console.log(`downloading ${name}.onnx (~175 MB, once) to ${file}`);
    const res = await fetch(RELEASE + name + '.onnx');
    if (!res.ok) throw new Error(`model download failed: HTTP ${res.status}`);
    fs.writeFileSync(file + '.part', Buffer.from(await res.arrayBuffer()));
    fs.renameSync(file + '.part', file);
  }
  const sha = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if (sha !== MODELS[name].sha256) throw new Error(`${file}: sha256 ${sha} does not match the expected ${name} model`);
  return file;
}

const sessions = new Map();
async function session(name) {
  if (!sessions.has(name)) {
    ort.env.wasm.numThreads = 1; // threads need a worker script path; single-threaded takes ~5 s a portrait
    sessions.set(name, ort.InferenceSession.create(fs.readFileSync(await modelFile(name))));
  }
  return sessions.get(name);
}

// Returns the mask as an 8-bit grayscale PNG buffer the size of the source image.
export async function maskImage(src, model = 'u2net_human_seg') {
  // Like rembg (PIL Image.open), ignore EXIF orientation so the mask lines up with the stored pixels.
  const img = sharp(src).removeAlpha().toColorspace('srgb');
  const { width, height } = await img.metadata();
  const { size: SIZE, mean: MEAN, std: STD } = MODELS[model] || {};
  if (!SIZE) throw new Error(`unknown mask model ${model}`);
  const rgb = await img.clone().resize(SIZE, SIZE, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer();
  let max = 0; for (const v of rgb) if (v > max) max = v;
  const scale = 1 / Math.max(max, 1e-6), n = SIZE * SIZE, x = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (rgb[i * 3 + c] * scale - MEAN[c]) / STD[c];
  const s = await session(model);
  const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, SIZE, SIZE]) });
  const pred = out[s.outputNames[0]].data; // first output, [1,1,SIZE,SIZE]
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { if (pred[i] < lo) lo = pred[i]; if (pred[i] > hi) hi = pred[i]; }
  const small = Buffer.alloc(n);
  for (let i = 0; i < n; i++) small[i] = Math.floor(((pred[i] - lo) / (hi - lo || 1)) * 255);
  return sharp(small, { raw: { width: SIZE, height: SIZE, channels: 1 } })
    .resize(width, height, { fit: 'fill', kernel: 'lanczos3' }).toColourspace('b-w').png().toBuffer();
}

export async function writeMask(src, dst, model) {
  fs.writeFileSync(dst, await maskImage(src, model));
  console.log('wrote', dst);
}
