#!/usr/bin/env node
/**
 * 批量校验 public/scenes/oms-*.jpg 尺寸与体积。
 *
 * 用法：
 *   node scripts/flow-gen/verify-scenes.mjs --plan scripts/vocab-plan/prompts-batch1.json
 *   node scripts/flow-gen/verify-scenes.mjs --from 1 --to 144
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..', '..');
const scenesDir = path.join(projectRoot, 'public', 'scenes');

const PY_CHECK = `
import json, os, sys
from PIL import Image

paths = json.loads(sys.argv[1])
results = []
for p in paths:
    if not os.path.exists(p):
        results.append({"path": p, "exists": False})
        continue
    size = os.path.getsize(p)
    try:
        with Image.open(p) as im:
            im.verify()
        with Image.open(p) as im:
            w, h = im.size
            fmt = im.format
        results.append({"path": p, "exists": True, "ok": True, "format": fmt, "width": w, "height": h, "bytes": size, "kb": round(size / 1024, 1)})
    except Exception as e:
        results.append({"path": p, "exists": True, "ok": False, "bytes": size, "error": str(e)})
print(json.dumps(results))
`;

function parseArgs(argv) {
  const opts = { plan: null, from: null, to: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--plan' && argv[i + 1]) opts.plan = argv[++i];
    else if (argv[i] === '--from' && argv[i + 1]) opts.from = Number(argv[++i]);
    else if (argv[i] === '--to' && argv[i + 1]) opts.to = Number(argv[++i]);
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  let ids = [];
  if (opts.plan) {
    const raw = JSON.parse(readFileSync(path.resolve(projectRoot, opts.plan), 'utf8'));
    const list = Array.isArray(raw) ? raw : raw.families || raw.items || raw.prompts || [];
    ids = list.map((x) => x.id);
  } else if (opts.from != null && opts.to != null) {
    for (let i = opts.from; i <= opts.to; i++) {
      ids.push(`oms-${String(i).padStart(3, '0')}`);
    }
  } else {
    console.error('Usage: node scripts/flow-gen/verify-scenes.mjs --plan <path> | --from 1 --to 144');
    process.exit(1);
  }

  const paths = ids.map((id) => path.join(scenesDir, `${id}.jpg`));
  const out = execFileSync('python3', ['-c', PY_CHECK, JSON.stringify(paths)], { encoding: 'utf8' });
  const rows = JSON.parse(out);

  const issues = [];
  let minKb = Infinity;
  let maxKb = 0;
  let totalBytes = 0;

  rows.forEach((r, idx) => {
    const id = ids[idx];
    if (!r.exists) {
      issues.push({ id, reason: 'missing' });
    } else if (!r.ok) {
      issues.push({ id, reason: `corrupt: ${r.error}` });
    } else {
      totalBytes += r.bytes;
      if (r.kb < minKb) minKb = r.kb;
      if (r.kb > maxKb) maxKb = r.kb;
      if (r.format !== 'JPEG' || r.width !== 1200 || r.height !== 800) {
        issues.push({ id, reason: `spec mismatch: ${r.format} ${r.width}x${r.height}` });
      }
      if (r.kb < 50 || r.kb > 250) {
        issues.push({ id, reason: `size out of range: ${r.kb}KB` });
      }
    }
  });

  const summary = {
    checked: ids.length,
    passed: ids.length - issues.length,
    issuesCount: issues.length,
    issues,
    minKb: minKb === Infinity ? 0 : minKb,
    maxKb,
    avgKb: rows.filter((r) => r.ok).length ? Number((totalBytes / 1024 / rows.filter((r) => r.ok).length).toFixed(1)) : 0,
    totalMb: Number((totalBytes / 1024 / 1024).toFixed(2)),
  };
  console.log(JSON.stringify(summary, null, 2));
  if (issues.length > 0) process.exit(1);
}

main();
