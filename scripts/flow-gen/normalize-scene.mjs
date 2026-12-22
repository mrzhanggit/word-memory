#!/usr/bin/env node
/**
 * 场景图标准化脚本：将 Google Flow 生成的原图居中裁切并高质量缩放到 1200×800 JPEG，
 * 输出到 public/scenes/<id>.jpg（默认质量 82%，目标体积 100–220KB）。
 *
 * 用法：
 *   node scripts/flow-gen/normalize-scene.mjs <inputPath> <familyId|outputPath> [--width 1200] [--height 800] [--quality 82]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..', '..');
const scenesDir = path.join(projectRoot, 'public', 'scenes');

const PYTHON_NORMALIZE_SCRIPT = `
import json, os, sys
from PIL import Image, ImageOps

input_path = sys.argv[1]
output_path = sys.argv[2]
target_w = int(sys.argv[3])
target_h = int(sys.argv[4])
initial_q = int(sys.argv[5])
min_kb = int(sys.argv[6])
max_kb = int(sys.argv[7])

with Image.open(input_path) as im:
    src_w, src_h = im.size
    im = ImageOps.exif_transpose(im)
    if im.mode in ("RGBA", "LA", "P"):
        bg = Image.new("RGB", im.size, (248, 244, 236))
        rgba = im.convert("RGBA")
        bg.paste(rgba, mask=rgba.split()[-1])
        im = bg
    elif im.mode != "RGB":
        im = im.convert("RGB")

    fitted = ImageOps.fit(im, (target_w, target_h), method=Image.Resampling.LANCZOS, centering=(0.5, 0.5))

os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)

def save_with_q(q):
    fitted.save(output_path, format="JPEG", quality=q, optimize=True, progressive=True, subsampling="4:2:0")
    return os.path.getsize(output_path)

used_q = initial_q
size_bytes = save_with_q(used_q)

# 若超出 220KB 则小幅下调质量至目标区间内，最低不低于 60
while size_bytes > max_kb * 1024 and used_q > 60:
    used_q -= 2
    size_bytes = save_with_q(used_q)

# 若过小（<100KB）则适度提高质量以保留钢笔细节，最高不超过 90
while size_bytes < min_kb * 1024 and used_q < 90:
    next_q = min(90, used_q + 2)
    next_size = save_with_q(next_q)
    if next_size > max_kb * 1024:
        size_bytes = save_with_q(used_q)
        break
    used_q = next_q
    size_bytes = next_size

print(json.dumps({
    "inputPath": os.path.abspath(input_path),
    "outputPath": os.path.abspath(output_path),
    "sourceWidth": src_w,
    "sourceHeight": src_h,
    "width": target_w,
    "height": target_h,
    "quality": used_q,
    "bytes": size_bytes,
    "kb": round(size_bytes / 1024, 1)
}, ensure_ascii=False))
`;

export function resolveOutputPath(target) {
  if (target.includes('/') || target.includes('\\') || /\.(jpe?g)$/i.test(target)) {
    return path.resolve(target);
  }
  return path.join(scenesDir, `${target}.jpg`);
}

export function normalizeSceneImage(inputPath, target, options = {}) {
  const absInput = path.resolve(inputPath);
  if (!existsSync(absInput)) {
    throw new Error(`Input image does not exist: ${absInput}`);
  }
  const outputPath = resolveOutputPath(target);
  const width = Number(options.width ?? 1200);
  const height = Number(options.height ?? 800);
  const quality = Number(options.quality ?? 82);
  const minKb = Number(options.minKb ?? 100);
  const maxKb = Number(options.maxKb ?? 220);

  mkdirSync(path.dirname(outputPath), { recursive: true });

  const stdout = execFileSync(
    'python3',
    ['-c', PYTHON_NORMALIZE_SCRIPT, absInput, outputPath, String(width), String(height), String(quality), String(minKb), String(maxKb)],
    { encoding: 'utf8' }
  ).trim();

  const result = JSON.parse(stdout);
  if (!existsSync(outputPath) || statSync(outputPath).size === 0) {
    throw new Error(`Normalized image was not created: ${outputPath}`);
  }
  return result;
}

function parseArgs(argv) {
  const positional = [];
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--width' && argv[i + 1]) opts.width = Number(argv[++i]);
    else if (arg === '--height' && argv[i + 1]) opts.height = Number(argv[++i]);
    else if (arg === '--quality' && argv[i + 1]) opts.quality = Number(argv[++i]);
    else if (arg === '--min-kb' && argv[i + 1]) opts.minKb = Number(argv[++i]);
    else if (arg === '--max-kb' && argv[i + 1]) opts.maxKb = Number(argv[++i]);
    else positional.push(arg);
  }
  return { positional, opts };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { positional, opts } = parseArgs(process.argv.slice(2));
  if (positional.length < 2) {
    console.error('Usage: node scripts/flow-gen/normalize-scene.mjs <inputPath> <familyId|outputPath> [--width 1200] [--height 800] [--quality 82]');
    process.exit(1);
  }
  const result = normalizeSceneImage(positional[0], positional[1], opts);
  console.log(JSON.stringify(result, null, 2));
}
