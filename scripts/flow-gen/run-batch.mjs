#!/usr/bin/env node
/**
 * 稳健批量场景生图脚本（Google Flow CLI `gflow`）。
 *
 * 特性：
 * - 支持 `--plan <prompts-batchK.json>`
 * - 断点续跑：自动跳过 `public/scenes/<id>.jpg` 已存在且非空的项（可用 `--force` 强制重跑）
 * - 礼貌节流：每张之间随机间隔 3.5–5.0 秒，避免触发 429 / WAF
 * - 异常重试：遇 429 / 临时网络或 token 拒绝自动指数退避重试
 * - 硬安全阀：批次开始前、每新生成 10 张、以及批次结束后均查询 `gflow credits list --json`，
 *   一旦余额低于 `--credit-floor`（默认 1050）立刻中止（退出码 42）并输出报警 JSON
 * - 标准化输出：每张实时居中裁切缩放到 1200×800 JPEG（100–220KB）并原子更新 manifest.json
 *
 * 用法：
 *   node scripts/flow-gen/run-batch.mjs --plan scripts/vocab-plan/prompts-batch1.json
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeSceneImage } from './normalize-scene.mjs';
import { getFlowCredits, loadManifest, saveManifest } from './run-scene.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..', '..');
const scenesDir = path.join(projectRoot, 'public', 'scenes');

const GFLOW_ENV = {
  ...process.env,
  GFLOW_CLI_UPDATE_CHECK: '0',
};

const EXIT_CREDIT_DROP = 42;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseJsonFromStdout(raw) {
  const trimmed = raw.trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace < firstBrace) {
    throw new Error(`Unable to locate JSON object in output:\n${trimmed.slice(0, 500)}`);
  }
  return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
}

function extractSavedPath(genJson) {
  const candidatePaths = [
    ...(Array.isArray(genJson?.files) ? genJson.files : []),
    ...(Array.isArray(genJson?.paths) ? genJson.paths : []),
    ...(Array.isArray(genJson?.images)
      ? genJson.images.map((x) => (typeof x === 'string' ? x : x?.path || x?.local_path || x?.file))
      : []),
    ...(Array.isArray(genJson?.outputs)
      ? genJson.outputs.map((x) => (typeof x === 'string' ? x : x?.path || x?.local_path || x?.file))
      : []),
    genJson?.output_file,
    genJson?.local_path,
    genJson?.path,
  ].filter((p) => typeof p === 'string' && p.length > 0);
  return candidatePaths.find((p) => existsSync(p)) || null;
}

function loadPlanItems(planPath) {
  const abs = path.resolve(projectRoot, planPath);
  const raw = JSON.parse(readFileSync(abs, 'utf8'));
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw.families)) return raw.families;
  if (Array.isArray(raw.items)) return raw.items;
  if (Array.isArray(raw.prompts)) return raw.prompts;
  throw new Error(`Unsupported plan JSON structure in ${abs}`);
}

function parseArgs(argv) {
  const opts = {
    plan: null,
    model: 'nano2',
    aspect: '4:3',
    profile: 'zhang22bin',
    project: 'c311fab1-6ac7-49b5-a2ec-570d0a6875dd',
    minDelayMs: 3500,
    maxDelayMs: 5000,
    maxRetries: 3,
    creditFloor: 1050,
    creditCheckEvery: 10,
    force: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--plan' && argv[i + 1]) opts.plan = argv[++i];
    else if (arg === '--model' && argv[i + 1]) opts.model = argv[++i];
    else if (arg === '--aspect' && argv[i + 1]) opts.aspect = argv[++i];
    else if (arg === '--profile' && argv[i + 1]) opts.profile = argv[++i];
    else if (arg === '--project' && argv[i + 1]) opts.project = argv[++i];
    else if (arg === '--min-delay-ms' && argv[i + 1]) opts.minDelayMs = Number(argv[++i]);
    else if (arg === '--max-delay-ms' && argv[i + 1]) opts.maxDelayMs = Number(argv[++i]);
    else if (arg === '--max-retries' && argv[i + 1]) opts.maxRetries = Number(argv[++i]);
    else if (arg === '--credit-floor' && argv[i + 1]) opts.creditFloor = Number(argv[++i]);
    else if (arg === '--credit-check-every' && argv[i + 1]) opts.creditCheckEvery = Number(argv[++i]);
    else if (arg === '--force') opts.force = true;
  }
  return opts;
}

function checkCreditSafety(opts, phaseLabel, manifest) {
  const info = getFlowCredits(opts.profile);
  manifest.account = {
    ...manifest.account,
    profile: info.profile,
    email: info.email ?? manifest.account?.email,
    latestCredits: info.credits,
    checkedAt: new Date().toISOString(),
  };
  saveManifest(manifest);
  console.log(`[credits:${phaseLabel}] profile=${info.profile} credits=${info.credits} floor=${opts.creditFloor}`);
  if (typeof info.credits !== 'number' || info.credits < opts.creditFloor) {
    console.error(
      JSON.stringify(
        {
          alert: 'CREDIT_SAFETY_VALVE_TRIGGERED',
          phase: phaseLabel,
          profile: info.profile,
          credits: info.credits,
          creditFloor: opts.creditFloor,
        },
        null,
        2
      )
    );
    process.exit(EXIT_CREDIT_DROP);
  }
  return info;
}

function isRetryableError(errText) {
  const lower = errText.toLowerCase();
  return (
    lower.includes('429') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('403') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('econnreset') ||
    lower.includes('temporarily') ||
    lower.includes('refused the token') ||
    lower.includes('502') ||
    lower.includes('503') ||
    lower.includes('504') ||
    lower.includes('network')
  );
}

async function generateOneWithRetry(item, opts) {
  let lastErr = null;
  for (let attempt = 1; attempt <= opts.maxRetries; attempt++) {
    const startedAt = Date.now();
    try {
      const cliArgs = [
        'image',
        'generate',
        item.imagePrompt,
        '--model',
        opts.model,
        '--aspect',
        opts.aspect,
        '--count',
        '1',
        '--profile',
        opts.profile,
        '--project',
        opts.project,
        '--json',
      ];
      const genStdout = execFileSync('gflow', cliArgs, {
        encoding: 'utf8',
        env: GFLOW_ENV,
        maxBuffer: 20 * 1024 * 1024,
      });
      const genJson = parseJsonFromStdout(genStdout);
      const rawPath = extractSavedPath(genJson);
      if (!rawPath) {
        throw new Error(`No saved image file found in gflow output for ${item.id}: ${JSON.stringify(genJson)}`);
      }
      return { genJson, rawPath, durationMs: Date.now() - startedAt, attempts: attempt };
    } catch (err) {
      lastErr = err;
      const errText = String(err?.stderr || err?.stdout || err?.message || err);
      const is429 = errText.includes('429') || errText.toLowerCase().includes('rate limit');
      const retryable = attempt < opts.maxRetries && (isRetryableError(errText) || attempt === 1);
      console.error(
        `[warn] ${item.id} attempt ${attempt}/${opts.maxRetries} failed (${is429 ? '429/rate-limit' : 'error'}): ${errText
          .replace(/\s+/g, ' ')
          .slice(0, 260)}`
      );
      if (!retryable) break;
      const baseWaitMs = is429 ? 20000 : 8000;
      const backoffMs = baseWaitMs * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 3000);
      console.log(`[retry] ${item.id} backing off ${(backoffMs / 1000).toFixed(1)}s before attempt ${attempt + 1}...`);
      await sleep(backoffMs);
    }
  }
  throw lastErr;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.plan) {
    console.error('Usage: node scripts/flow-gen/run-batch.mjs --plan <prompts-batchK.json> [--model nano2] [--aspect 4:3] [--force]');
    process.exit(1);
  }

  const items = loadPlanItems(opts.plan);
  const manifest = loadManifest();
  const batchStartCredits = checkCreditSafety(opts, 'batch-start', manifest);

  let skipped = 0;
  let generated = 0;
  let failed = 0;
  const failures = [];
  const batchStartedAt = Date.now();

  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    const id = item.id;
    if (!id || !item.imagePrompt) {
      throw new Error(`Invalid item at index ${idx} in ${opts.plan}: missing id or imagePrompt`);
    }

    const outPath = path.join(scenesDir, `${id}.jpg`);
    const relOutPath = path.join('public', 'scenes', `${id}.jpg`);

    if (!opts.force && existsSync(outPath) && statSync(outPath).size >= 10 * 1024) {
      skipped++;
      console.log(`[${idx + 1}/${items.length}] ${id} skip (already exists: ${(statSync(outPath).size / 1024).toFixed(1)} KB)`);
      continue;
    }

    if (generated > 0) {
      const delayMs =
        opts.minDelayMs + Math.floor(Math.random() * Math.max(1, opts.maxDelayMs - opts.minDelayMs));
      await sleep(delayMs);
    }

    manifest.items[id] = {
      ...(manifest.items[id] || {}),
      id,
      title: item.title || manifest.items[id]?.title || null,
      batch: item.batch ?? null,
      status: 'generating',
      prompt: item.imagePrompt,
      model: opts.model,
      aspect: opts.aspect,
      profile: opts.profile,
      startedAt: new Date().toISOString(),
    };
    saveManifest(manifest);

    try {
      const { genJson, rawPath, durationMs, attempts } = await generateOneWithRetry(item, opts);
      const norm = normalizeSceneImage(rawPath, id, {
        width: manifest.defaults?.targetWidth ?? 1200,
        height: manifest.defaults?.targetHeight ?? 800,
        quality: manifest.defaults?.jpegQuality ?? 82,
        minKb: manifest.defaults?.targetKbRange?.[0] ?? 100,
        maxKb: manifest.defaults?.targetKbRange?.[1] ?? 220,
      });

      manifest.items[id] = {
        id,
        title: item.title || null,
        batch: item.batch ?? null,
        status: 'done',
        prompt: item.imagePrompt,
        model: opts.model,
        aspect: opts.aspect,
        profile: opts.profile,
        attempts,
        durationMs,
        generatedAt: new Date().toISOString(),
        rawPath,
        outputPath: relOutPath,
        sourceWidth: norm.sourceWidth,
        sourceHeight: norm.sourceHeight,
        width: norm.width,
        height: norm.height,
        jpegQuality: norm.quality,
        bytes: norm.bytes,
        kb: norm.kb,
        flowMeta: {
          mode: genJson?.mode ?? 't2i',
          projectId: genJson?.project_id ?? genJson?.projectId ?? opts.project,
          mediaId: genJson?.media_id ?? genJson?.mediaId ?? genJson?.ids?.[0] ?? null,
        },
      };
      saveManifest(manifest);

      generated++;
      console.log(
        `[${idx + 1}/${items.length}] ${id} done ${(durationMs / 1000).toFixed(1)}s | ${norm.width}x${norm.height} q=${norm.quality} ${norm.kb}KB (attempts=${attempts})`
      );

      if (generated % opts.creditCheckEvery === 0) {
        checkCreditSafety(opts, `after-${generated}-generated`, manifest);
      }
    } catch (err) {
      failed++;
      const errMsg = String(err?.stderr || err?.message || err).slice(0, 1000);
      manifest.items[id] = {
        ...manifest.items[id],
        status: 'failed',
        error: errMsg,
        failedAt: new Date().toISOString(),
      };
      saveManifest(manifest);
      failures.push({ id, error: errMsg.slice(0, 260) });
      console.error(`[${idx + 1}/${items.length}] ${id} FAILED: ${errMsg.slice(0, 260)}`);
    }
  }

  const batchEndCredits = checkCreditSafety(opts, 'batch-end', manifest);
  const summary = {
    plan: opts.plan,
    total: items.length,
    generated,
    skipped,
    failed,
    failures,
    creditsBefore: batchStartCredits.credits,
    creditsAfter: batchEndCredits.credits,
    creditsSpent: batchStartCredits.credits - batchEndCredits.credits,
    elapsedSec: Number(((Date.now() - batchStartedAt) / 1000).toFixed(1)),
  };
  console.log('=== BATCH SUMMARY ===');
  console.log(JSON.stringify(summary, null, 2));
  if (failed > 0) process.exit(2);
}

main();
