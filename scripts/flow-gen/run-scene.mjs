#!/usr/bin/env node
/**
 * 断点续跑单张场景生图脚本（基于 Google Flow CLI `gflow`）。
 *
 * 功能：
 * 1. 从指定的词族规划 JSON（如 scripts/vocab-plan/pilot-3.json）读取指定 id 的 imagePrompt；
 * 2. 生图前查询真实积分（gflow credits list --json）；
 * 3. 调用 gflow image generate 生成单张原图，保存到 scripts/flow-gen/raw/<id>.png；
 * 4. 生图后再次查询真实积分，计算单张实际扣费；
 * 5. 调用 normalize-scene.mjs 居中裁切缩放为 1200×800 JPEG，写入 public/scenes/<id>.jpg；
 * 6. 原子写入 scripts/flow-gen/manifest.json，记录完整元数据以支持断点续跑。
 *
 * 用法：
 *   node scripts/flow-gen/run-scene.mjs --plan scripts/vocab-plan/pilot-3.json --id oms-001 [--model nano2] [--aspect 4:3] [--force]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeSceneImage } from './normalize-scene.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..', '..');
const manifestPath = path.join(__dirname, 'manifest.json');
const rawDir = path.join(__dirname, 'raw');

const GFLOW_ENV = {
  ...process.env,
  GFLOW_CLI_UPDATE_CHECK: '0',
};

function parseJsonFromStdout(raw) {
  const trimmed = raw.trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace < firstBrace) {
    throw new Error(`Unable to locate JSON object in output:\n${trimmed.slice(0, 500)}`);
  }
  return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
}

export function getFlowCredits(profile = 'zhang22bin') {
  const stdout = execFileSync('gflow', ['credits', 'list', '--json'], {
    encoding: 'utf8',
    env: GFLOW_ENV,
    maxBuffer: 10 * 1024 * 1024,
  });
  const data = parseJsonFromStdout(stdout);
  const found = (data.profiles || []).find((p) => p.profile === profile) || data.profiles?.[0];
  return {
    totalCredits: data.total_credits,
    profile: found?.profile ?? profile,
    email: found?.email ?? null,
    credits: found?.credits ?? data.total_credits,
    raw: data,
  };
}

export function loadManifest() {
  if (!existsSync(manifestPath)) {
    return {
      version: 1,
      packId: 'old-man-sea',
      account: {},
      defaults: {
        model: 'nano2',
        aspect: '4:3',
        count: 1,
        targetWidth: 1200,
        targetHeight: 800,
        jpegQuality: 82,
        targetKbRange: [100, 220],
      },
      items: {},
    };
  }
  return JSON.parse(readFileSync(manifestPath, 'utf8'));
}

export function saveManifest(manifest) {
  const tmpPath = `${manifestPath}.tmp`;
  writeFileSync(tmpPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  renameSync(tmpPath, manifestPath);
}

function loadPlanItems(planPath) {
  const abs = path.resolve(projectRoot, planPath);
  const raw = JSON.parse(readFileSync(abs, 'utf8'));
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw.families)) return raw.families;
  if (Array.isArray(raw.items)) return raw.items;
  throw new Error(`Unsupported plan JSON structure in ${abs}`);
}

function parseArgs(argv) {
  const opts = {
    plan: 'scripts/vocab-plan/pilot-3.json',
    id: null,
    model: 'nano2',
    aspect: '4:3',
    profile: 'zhang22bin',
    force: false,
    project: null,
    projectName: 'word-memory-oms-pilot',
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--plan' && argv[i + 1]) opts.plan = argv[++i];
    else if (arg === '--id' && argv[i + 1]) opts.id = argv[++i];
    else if (arg === '--model' && argv[i + 1]) opts.model = argv[++i];
    else if (arg === '--aspect' && argv[i + 1]) opts.aspect = argv[++i];
    else if (arg === '--profile' && argv[i + 1]) opts.profile = argv[++i];
    else if (arg === '--project' && argv[i + 1]) opts.project = argv[++i];
    else if (arg === '--project-name' && argv[i + 1]) opts.projectName = argv[++i];
    else if (arg === '--force') opts.force = true;
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.id) {
    console.error('Usage: node scripts/flow-gen/run-scene.mjs --plan <path> --id <familyId> [--model nano2] [--aspect 4:3] [--force]');
    process.exit(1);
  }

  const manifest = loadManifest();
  const existing = manifest.items[opts.id];
  if (existing && existing.status === 'done' && !opts.force) {
    console.log(JSON.stringify({ skipped: true, id: opts.id, item: existing }, null, 2));
    return;
  }

  const items = loadPlanItems(opts.plan);
  const target = items.find((item) => item.id === opts.id);
  if (!target) {
    throw new Error(`Family id "${opts.id}" not found in ${opts.plan}`);
  }
  if (!target.imagePrompt || typeof target.imagePrompt !== 'string') {
    throw new Error(`Family id "${opts.id}" has no valid imagePrompt`);
  }

  mkdirSync(rawDir, { recursive: true });
  const rawPath = path.join(rawDir, `${opts.id}.png`);
  const relRawPath = path.relative(projectRoot, rawPath);
  const relOutPath = path.join('public', 'scenes', `${opts.id}.jpg`);

  const before = getFlowCredits(opts.profile);
  const startedAt = Date.now();

  manifest.items[opts.id] = {
    id: opts.id,
    title: target.title || null,
    status: 'generating',
    prompt: target.imagePrompt,
    model: opts.model,
    aspect: opts.aspect,
    profile: before.profile,
    creditsBefore: before.credits,
    startedAt: new Date(startedAt).toISOString(),
  };
  saveManifest(manifest);

  let genJson = null;
  try {
    const cliArgs = [
      'image',
      'generate',
      target.imagePrompt,
      '--model',
      opts.model,
      '--aspect',
      opts.aspect,
      '--count',
      '1',
      '--profile',
      opts.profile,
      ...(opts.project ? ['--project', opts.project] : ['--project-name', opts.projectName]),
      '--json',
    ];
    const genStdout = execFileSync(
      'gflow',
      cliArgs,
      {
        encoding: 'utf8',
        env: GFLOW_ENV,
        maxBuffer: 20 * 1024 * 1024,
      }
    );
    genJson = parseJsonFromStdout(genStdout);
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    manifest.items[opts.id] = {
      ...manifest.items[opts.id],
      status: 'failed',
      durationMs,
      error: String(err?.stderr || err?.message || err).slice(0, 1000),
      failedAt: new Date().toISOString(),
    };
    saveManifest(manifest);
    throw err;
  }

  const durationMs = Date.now() - startedAt;
  const candidatePaths = [
    ...(Array.isArray(genJson?.files) ? genJson.files : []),
    ...(Array.isArray(genJson?.paths) ? genJson.paths : []),
    ...(Array.isArray(genJson?.images) ? genJson.images.map((x) => (typeof x === 'string' ? x : x?.path || x?.local_path || x?.file)) : []),
    ...(Array.isArray(genJson?.outputs) ? genJson.outputs.map((x) => (typeof x === 'string' ? x : x?.path || x?.local_path || x?.file)) : []),
    genJson?.output_file,
    genJson?.local_path,
    genJson?.path,
    rawPath,
  ].filter((p) => typeof p === 'string' && p.length > 0);
  const actualRawPath = candidatePaths.find((p) => existsSync(p));
  if (!actualRawPath) {
    throw new Error(`Image generated but no local file found in gflow output: ${JSON.stringify(genJson)}`);
  }

  const after = getFlowCredits(opts.profile);
  const norm = normalizeSceneImage(actualRawPath, opts.id, {
    width: manifest.defaults?.targetWidth ?? 1200,
    height: manifest.defaults?.targetHeight ?? 800,
    quality: manifest.defaults?.jpegQuality ?? 82,
    minKb: manifest.defaults?.targetKbRange?.[0] ?? 100,
    maxKb: manifest.defaults?.targetKbRange?.[1] ?? 220,
  });

  const record = {
    id: opts.id,
    title: target.title || null,
    status: 'done',
    prompt: target.imagePrompt,
    model: opts.model,
    aspect: opts.aspect,
    profile: after.profile,
    creditsBefore: before.credits,
    creditsAfter: after.credits,
    creditsCost: typeof before.credits === 'number' && typeof after.credits === 'number'
      ? before.credits - after.credits
      : null,
    durationMs,
    generatedAt: new Date().toISOString(),
    rawPath: actualRawPath,
    outputPath: relOutPath,
    sourceWidth: norm.sourceWidth,
    sourceHeight: norm.sourceHeight,
    width: norm.width,
    height: norm.height,
    jpegQuality: norm.quality,
    bytes: norm.bytes,
    kb: norm.kb,
    flowMeta: genJson ? {
      mode: genJson.mode ?? null,
      projectId: genJson.project_id ?? genJson.projectId ?? null,
      mediaId: genJson.media_id ?? genJson.mediaId ?? genJson.ids?.[0] ?? null,
    } : null,
  };

  manifest.account = {
    ...manifest.account,
    profile: after.profile,
    email: after.email ?? manifest.account?.email,
    latestCredits: after.credits,
    checkedAt: new Date().toISOString(),
  };
  manifest.items[opts.id] = record;
  saveManifest(manifest);

  console.log(JSON.stringify(record, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
