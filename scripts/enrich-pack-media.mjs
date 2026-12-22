#!/usr/bin/env node
/**
 * 增量补齐词包词典数据（public/dictionary.json）与英/美真人发音（public/audio/）。
 *
 * 复用 scripts/fetch-youdao-dict.mjs 与 scripts/fetch-youdao-audio.mjs 的数据格式与命名规则：
 *   - 词典 schema: { us, uk, cn, exam, ex, auth, orig }
 *   - 音频命名（与 src/lib/audioUrl.ts 严格一致）:
 *       美音 (type=2): <safe>.mp3
 *       英音 (type=1): <safe>_uk.mp3
 *
 * 特性：
 *   - 断点续跑：自动跳过词典已存在词条与校验通过的音频文件
 *   - 无损合并：每次落盘前强制校验 baseline 原有词条 100% 完好，采用临时文件原子替换
 *   - 严格音频校验：拒绝 HTML 报错页 / 过小样本 / 非音频魔数（仅接受 ID3 / MPEG sync / RIFF）
 *
 * 用法：
 *   node scripts/enrich-pack-media.mjs
 *   node scripts/enrich-pack-media.mjs --plan=scripts/vocab-plan/old-man-sea-plan.json --concurrency=7
 *   node scripts/enrich-pack-media.mjs --dict-only
 *   node scripts/enrich-pack-media.mjs --audio-only
 *   node scripts/enrich-pack-media.mjs --verify-only
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const getArg = (name, def) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : def;
};

const PLAN_PATH = path.resolve(ROOT, getArg('plan', 'scripts/vocab-plan/old-man-sea-plan.json'));
const DICT_PATH = path.resolve(ROOT, getArg('dict', 'public/dictionary.json'));
const AUDIO_DIR = path.resolve(ROOT, getArg('audio-dir', 'public/audio'));
const CONCURRENCY = Math.max(1, Math.min(12, Number(getArg('concurrency', '7')) || 7));
const DELAY_MS = Math.max(0, Number(getArg('delay', '40')) || 40);
const SAVE_EVERY = Math.max(10, Number(getArg('save-every', '50')) || 50);
const DICT_ONLY = args.includes('--dict-only');
const AUDIO_ONLY = args.includes('--audio-only');
const VERIFY_ONLY = args.includes('--verify-only');

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

// ---------- 工具函数 ----------
const strip = (s) =>
  (s || '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const uniq = (arr) => [...new Set(arr)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 与 src/lib/audioUrl.ts 的 audioFileName 保持 100% 一致 */
function audioFileName(word, accent = 'us') {
  const safe = word.trim().toLowerCase().replace(/[^a-z0-9-]/g, '_');
  return accent === 'uk' ? `${safe}_uk.mp3` : `${safe}.mp3`;
}

/** 校验音频 Buffer 是否为有效 MP3/RIFF 音频（过滤空文件、HTML 报错页、JSON 报错等） */
function isValidAudioBuffer(buf) {
  if (!buf || buf.length < 800) return false;
  const headAscii = buf.subarray(0, 64).toString('ascii').trimStart().toLowerCase();
  if (
    headAscii.startsWith('<html') ||
    headAscii.startsWith('<!doctype') ||
    headAscii.startsWith('<?xml') ||
    headAscii.startsWith('{') ||
    headAscii.startsWith('[')
  ) {
    return false;
  }
  const isId3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33; // "ID3"
  const isMpegSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0; // MPEG audio frame sync
  const isRiff =
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46; // "RIFF" (Youdao high-quality WAV)
  return isId3 || isMpegSync || isRiff;
}

function isValidAudioFile(filePath) {
  if (!fs.existsSync(filePath)) return false;
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size < 800) return false;
    const fd = fs.openSync(filePath, 'r');
    const head = Buffer.alloc(64);
    const bytesRead = fs.readSync(fd, head, 0, 64, 0);
    fs.closeSync(fd);
    if (bytesRead < 4) return false;
    // Construct a mock length check using stat.size by verifying magic bytes on head
    const headAscii = head.subarray(0, bytesRead).toString('ascii').trimStart().toLowerCase();
    if (
      headAscii.startsWith('<html') ||
      headAscii.startsWith('<!doctype') ||
      headAscii.startsWith('<?xml') ||
      headAscii.startsWith('{') ||
      headAscii.startsWith('[')
    ) {
      return false;
    }
    const isId3 = head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33;
    const isMpegSync = head[0] === 0xff && (head[1] & 0xe0) === 0xe0;
    const isRiff =
      head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46;
    return isId3 || isMpegSync || isRiff;
  } catch {
    return false;
  }
}

/** 从词包规划 JSON 提取去重且规范化后的词表 */
function loadPlanWords(planPath) {
  const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));
  const seen = new Set();
  const words = [];
  for (const batch of plan.batches || []) {
    for (const family of batch.families || []) {
      for (const w of family.words || []) {
        const norm = String(w?.word || '').trim().toLowerCase();
        if (norm && !seen.has(norm)) {
          seen.add(norm);
          words.push(norm);
        }
      }
    }
  }
  return words;
}

/** 抓取单个词的有道词典条目（字段与 scripts/fetch-youdao-dict.mjs 保持完全一致） */
async function fetchWordDict(word) {
  const url = `https://dict.youdao.com/jsonapi?q=${encodeURIComponent(word)}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': UA },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const d = await res.json();

  const out = {};
  const sw = d?.simple?.word?.[0];
  const ew = d?.ec?.word?.[0];

  // 音标
  const us = sw?.usphone || ew?.usphone;
  const uk = sw?.ukphone || ew?.ukphone;
  if (us) out.us = strip(us);
  if (uk) out.uk = strip(uk);

  // 中文释义（仅取 ec，避开版权词典）
  const cn = [];
  for (const t of ew?.trs || []) {
    const line = (t?.tr?.[0]?.l?.i || []).join('; ');
    if (line) cn.push(strip(line));
  }
  if (cn.length) out.cn = uniq(cn).slice(0, 4);

  // 学段标签
  if (Array.isArray(d?.ec?.exam_type) && d.ec.exam_type.length) {
    out.exam = d.ec.exam_type;
  }

  // 双语例句
  const ex = [];
  for (const p of d?.blng_sents_part?.['sentence-pair'] || []) {
    const en = strip(p.sentence);
    const zh = strip(p['sentence-translation']);
    if (en && zh) ex.push({ en, zh });
  }
  if (ex.length) out.ex = ex.slice(0, 3);

  // 权威例句
  const auth = [];
  for (const s of d?.auth_sents_part?.sent || []) {
    const en = strip(s.foreign);
    if (!en) continue;
    const src = strip(s.source).split(':')[0].split('：')[0].trim();
    auth.push(src ? { en, src } : { en });
  }
  if (auth.length) out.auth = auth.slice(0, 3);

  // 原声例句
  const orig = [];
  for (const s of d?.media_sents_part?.sent || []) {
    const sn = s?.snippets?.snippet?.[0];
    const en = strip(s.eng);
    if (!en || !sn) continue;
    const isVideo = s['@mediatype'] === 'video';
    const item = { en };
    const zh = strip(s.chn);
    if (zh) item.zh = zh;
    if (sn.source) item.src = strip(sn.source);
    if (sn.duration) item.dur = Math.round(Number(sn.duration) / 1000);
    if (isVideo) {
      item.type = 'video';
      if (sn.imageUrl) item.cover = sn.imageUrl;
    } else if (sn.streamUrl) {
      item.audio = sn.streamUrl.replace(/^http:\/\//, 'https://');
    }
    orig.push(item);
  }
  if (orig.length) out.orig = orig.slice(0, 3);

  return out;
}

/** 原子写入 dictionary.json，写入前强制校验原有 baseline key 100% 未丢且内容未篡改 */
function saveDictSafely(dictPath, dict, baselineEntries) {
  for (const [k, origJson] of baselineEntries) {
    if (!(k in dict)) {
      throw new Error(`安全校验失败：原有词条 "${k}" 丢失，拒绝写盘！`);
    }
    if (JSON.stringify(dict[k]) !== origJson) {
      throw new Error(`安全校验失败：原有词条 "${k}" 内容被意外修改，拒绝写盘！`);
    }
  }
  const tmpPath = `${dictPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(dict), 'utf8');
  fs.renameSync(tmpPath, dictPath);
}

/** 并发工作池 */
async function runPool(items, worker, concurrency) {
  let cursor = 0;
  const step = async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      await worker(items[idx], idx);
      if (DELAY_MS > 0 && cursor < items.length) {
        await sleep(DELAY_MS);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, step));
}

/** 下载单个音频文件并校验魔数，原子写入 */
async function downloadAudio(word, accent, outDir) {
  const type = accent === 'uk' ? 1 : 2;
  const file = audioFileName(word, accent);
  const dest = path.join(outDir, file);
  const tmp = `${dest}.tmp.${process.pid}`;
  const url = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(word)}&type=${type}`;

  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html') || ct.includes('application/json') || ct.includes('text/plain')) {
        throw new Error(`非音频 Content-Type: ${ct}`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (!isValidAudioBuffer(buf)) {
        const preview = buf.subarray(0, 16).toString('hex');
        throw new Error(`无效音频内容 (${buf.length}B, head=${preview})`);
      }
      fs.writeFileSync(tmp, buf);
      fs.renameSync(tmp, dest);
      return { ok: true, bytes: buf.length, file };
    } catch (e) {
      if (fs.existsSync(tmp)) {
        try {
          fs.unlinkSync(tmp);
        } catch {}
      }
      if (attempt === 4) {
        return { ok: false, error: e.message, file, word, accent };
      }
      await sleep(400 * Math.pow(2, attempt - 1));
    }
  }
}

/** 完整性校验与统计报告 */
function printVerificationReport(planWords, dict, baselineCount, audioDir) {
  const totalDictKeys = Object.keys(dict).length;
  const planSet = new Set(planWords);

  const missingDict = [];
  const fieldHits = { us: 0, uk: 0, cn: 0, exam: 0, ex: 0, auth: 0, orig: 0 };
  for (const w of planWords) {
    const e = dict[w];
    if (!e) {
      missingDict.push(w);
    } else {
      if (e.us) fieldHits.us++;
      if (e.uk) fieldHits.uk++;
      if (e.cn?.length) fieldHits.cn++;
      if (e.exam?.length) fieldHits.exam++;
      if (e.ex?.length) fieldHits.ex++;
      if (e.auth?.length) fieldHits.auth++;
      if (e.orig?.length) fieldHits.orig++;
    }
  }

  const missingUs = [];
  const missingUk = [];
  const badPlanAudio = [];

  for (const w of planWords) {
    const usFile = path.join(audioDir, audioFileName(w, 'us'));
    const ukFile = path.join(audioDir, audioFileName(w, 'uk'));

    if (!fs.existsSync(usFile)) {
      missingUs.push(w);
    } else if (!isValidAudioFile(usFile)) {
      badPlanAudio.push(path.basename(usFile));
    }

    if (!fs.existsSync(ukFile)) {
      missingUk.push(w);
    } else if (!isValidAudioFile(ukFile)) {
      badPlanAudio.push(path.basename(ukFile));
    }
  }

  // 全目录音频健康扫描（确认没有任何 0 字节或坏文件）
  const allAudioFiles = fs.readdirSync(audioDir).filter((f) => f.endsWith('.mp3'));
  const allBadAudio = [];
  for (const f of allAudioFiles) {
    if (!isValidAudioFile(path.join(audioDir, f))) {
      allBadAudio.push(f);
    }
  }

  const dictHit = planWords.length - missingDict.length;
  const usHit = planWords.length - missingUs.length - badPlanAudio.filter((f) => !f.endsWith('_uk.mp3')).length;
  const ukHit = planWords.length - missingUk.length - badPlanAudio.filter((f) => f.endsWith('_uk.mp3')).length;

  console.log('\n==================== 完整性验收报告 ====================');
  console.log(`词包总词数: ${planWords.length} (去重 ${planSet.size})`);
  console.log(`词典总条目: ${totalDictKeys} (原有基线 ${baselineCount}, 词包命中 ${dictHit}/${planWords.length} = ${((dictHit / planWords.length) * 100).toFixed(2)}%)`);
  console.log(
    `词包字段覆盖: us=${fieldHits.us}, uk=${fieldHits.uk}, cn=${fieldHits.cn}, exam=${fieldHits.exam}, ex=${fieldHits.ex}, auth=${fieldHits.auth}, orig=${fieldHits.orig}`,
  );
  console.log(`缺失词典词 (${missingDict.length}): ${missingDict.length ? missingDict.join(', ') : '无'}`);
  console.log(`美音覆盖: ${usHit}/${planWords.length} (${((usHit / planWords.length) * 100).toFixed(2)}%) | 缺失 (${missingUs.length}): ${missingUs.length ? missingUs.join(', ') : '无'}`);
  console.log(`英音覆盖: ${ukHit}/${planWords.length} (${((ukHit / planWords.length) * 100).toFixed(2)}%) | 缺失 (${missingUk.length}): ${missingUk.length ? missingUk.join(', ') : '无'}`);
  console.log(`音频目录文件总数: ${allAudioFiles.length} | 词包坏文件: ${badPlanAudio.length} | 全目录坏文件: ${allBadAudio.length}`);
  if (allBadAudio.length) {
    console.log(`坏文件列表: ${allBadAudio.join(', ')}`);
  }
  console.log('========================================================\n');
}

// ---------- 主流程 ----------
async function main() {
  const planWords = loadPlanWords(PLAN_PATH);
  const dict = fs.existsSync(DICT_PATH) ? JSON.parse(fs.readFileSync(DICT_PATH, 'utf8')) : {};
  const baselineEntries = Object.entries(dict).map(([k, v]) => [k, JSON.stringify(v)]);

  console.log(`规划词数: ${planWords.length} | 现有词典: ${baselineEntries.length} | 并发: ${CONCURRENCY} | 限速: ${DELAY_MS}ms`);

  if (VERIFY_ONLY) {
    printVerificationReport(planWords, dict, baselineEntries.length, AUDIO_DIR);
    return;
  }

  // ===== 阶段 1: 词典补齐 =====
  if (!AUDIO_ONLY) {
    const missingDictWords = planWords.filter((w) => !dict[w]);
    console.log(`\n[阶段 1/2] 词典差集: ${missingDictWords.length} 个待补齐`);

    if (missingDictWords.length > 0) {
      const started = Date.now();
      let done = 0;
      let added = 0;
      let sinceSave = 0;
      const dictFailed = [];

      await runPool(
        missingDictWords,
        async (word) => {
          for (let attempt = 1; attempt <= 4; attempt++) {
            try {
              const entry = await fetchWordDict(word);
              if (
                entry.us ||
                entry.uk ||
                entry.cn?.length ||
                entry.ex?.length ||
                entry.auth?.length ||
                entry.orig?.length
              ) {
                dict[word] = entry;
                added++;
                sinceSave++;
              } else {
                dictFailed.push({ word, reason: '有道接口无有效释义或例句返回' });
              }
              break;
            } catch (e) {
              if (attempt === 4) {
                dictFailed.push({ word, reason: e.message });
              } else {
                await sleep(500 * Math.pow(2, attempt - 1));
              }
            }
          }
          done++;
          if (sinceSave >= SAVE_EVERY) {
            sinceSave = 0;
            saveDictSafely(DICT_PATH, dict, baselineEntries);
          }
          if (done % 25 === 0 || done === missingDictWords.length) {
            process.stdout.write(
              `\r  词典进度 ${done}/${missingDictWords.length} (新增 ${added}, 无返回/失败 ${dictFailed.length})`,
            );
          }
        },
        CONCURRENCY,
      );
      process.stdout.write('\n');

      // 最终原子落盘（含 baseline 100% 校验）
      saveDictSafely(DICT_PATH, dict, baselineEntries);
      const secs = ((Date.now() - started) / 1000).toFixed(1);
      const sizeKB = (fs.statSync(DICT_PATH).size / 1024).toFixed(0);
      console.log(`✓ 词典写入完成: 总计 ${Object.keys(dict).length} 条 (${sizeKB} KB), 本次新增 ${added}, 失败/无返回 ${dictFailed.length}, 耗时 ${secs}s`);
      if (dictFailed.length) {
        console.log('  词典未命中列表:', dictFailed.map((x) => `${x.word}(${x.reason})`).join(', '));
      }
    }
  }

  // ===== 阶段 2: 英/美音频补齐 =====
  if (!DICT_ONLY) {
    fs.mkdirSync(AUDIO_DIR, { recursive: true });
    const audioTasks = [];
    for (const w of planWords) {
      for (const accent of ['us', 'uk']) {
        const file = audioFileName(w, accent);
        const full = path.join(AUDIO_DIR, file);
        if (!isValidAudioFile(full)) {
          audioTasks.push({ word: w, accent, file });
        }
      }
    }

    console.log(`\n[阶段 2/2] 音频差集: ${audioTasks.length} 条待下载 (美音+英音)`);

    if (audioTasks.length > 0) {
      const started = Date.now();
      let done = 0;
      let ok = 0;
      let totalBytes = 0;
      const audioFailed = [];

      await runPool(
        audioTasks,
        async (task) => {
          const res = await downloadAudio(task.word, task.accent, AUDIO_DIR);
          if (res.ok) {
            ok++;
            totalBytes += res.bytes;
          } else {
            audioFailed.push(res);
          }
          done++;
          if (done % 50 === 0 || done === audioTasks.length) {
            process.stdout.write(
              `\r  音频进度 ${done}/${audioTasks.length} (成功 ${ok}, 失败 ${audioFailed.length})`,
            );
          }
        },
        CONCURRENCY,
      );
      process.stdout.write('\n');

      const secs = ((Date.now() - started) / 1000).toFixed(1);
      console.log(
        `✓ 音频下载完成: 成功 ${ok}/${audioTasks.length}, 失败 ${audioFailed.length}, ${(totalBytes / 1024 / 1024).toFixed(2)} MB, 耗时 ${secs}s`,
      );
      if (audioFailed.length) {
        console.log(
          '  音频失败列表:',
          audioFailed.map((x) => `${x.file}(${x.error})`).join(', '),
        );
      }
    }
  }

  printVerificationReport(planWords, dict, baselineEntries.length, AUDIO_DIR);
}

main().catch((err) => {
  console.error('\n× 执行异常:', err);
  process.exit(1);
});
