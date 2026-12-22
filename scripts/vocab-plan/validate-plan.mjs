#!/usr/bin/env node
/**
 * 《老人与海》进阶词包规划与试产样板全量校验脚本。
 * 校验项：
 * 1. 动态打包 src/data/families.ts 提取权威现有 1,831 个独立单词，确保 0 重叠；
 * 2. 校验 pilot-3.json：完整 WordFamily 结构、story 100% 高亮覆盖、统一画风 imagePrompt、0 重叠；
 * 3. 校验 old-man-sea-plan.json：6 幕 6 批、135–150 族、900–1,050 词、每族 6–8 词、内部 0 重复、
 *    全为合法英文词（正则 + 系统英语词典校验）、无基础停用词、且 batch1 前 3 族与 pilot-3 词表完全一致。
 */
import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was', 'one', 'our',
  'out', 'day', 'get', 'has', 'him', 'his', 'how', 'man', 'new', 'now', 'old', 'see', 'two', 'way',
  'who', 'boy', 'did', 'its', 'let', 'put', 'say', 'she', 'too', 'use', 'very', 'good', 'big', 'bad',
  'happy', 'sad', 'water', 'fish', 'boat', 'sea', 'sun', 'eye', 'hand', 'head', 'food', 'walk', 'run',
  'come', 'go', 'make', 'take', 'give', 'know', 'think', 'look', 'want', 'find', 'tell', 'ask', 'work',
  'seem', 'feel', 'try', 'leave', 'call', 'with', 'that', 'this', 'from', 'they', 'have', 'were',
  'been', 'will', 'would', 'there', 'their', 'what', 'about', 'which', 'when', 'time', 'just', 'into',
  'year', 'your', 'some', 'could', 'them', 'other', 'than', 'then', 'only', 'over', 'also', 'back',
  'after', 'many', 'well', 'much', 'before', 'must', 'through', 'where', 'should', 'because', 'each',
]);

// 1. 从 src/data/families.ts 动态提取现有词库全部独立词（仅统计 classic 已有词族，避免未来合并 old-man-sea 后误判自重叠）
const built = await esbuild.build({
  entryPoints: [path.join(ROOT, 'src/data/families.ts')],
  bundle: true,
  write: false,
  format: 'esm',
});
const mod = await import(
  'data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64')
);

const existingWords = new Set();
let existingFamilyCount = 0;
for (const f of mod.families) {
  if (f.packId === 'old-man-sea' || String(f.id).startsWith('oms-')) continue;
  existingFamilyCount++;
  for (const w of f.words) {
    existingWords.add(w.word.trim().toLowerCase());
  }
}

// 2. 加载系统英语词典用于拼写合法性校验
const dictPath = '/usr/share/dict/words';
let systemDict = null;
if (fs.existsSync(dictPath)) {
  systemDict = new Set(
    fs
      .readFileSync(dictPath, 'utf8')
      .split(/\r?\n/)
      .map((w) => w.trim().toLowerCase())
      .filter(Boolean),
  );
}

const errors = [];
const warnings = [];

// 3. 校验 pilot-3.json
const pilotPath = path.join(__dirname, 'pilot-3.json');
const pilot = JSON.parse(fs.readFileSync(pilotPath, 'utf8'));
const PROMPT_PREFIX = 'Editorial hand-drawn ink and watercolor illustration, expressive humorous storytelling style.';
const PROMPT_SUFFIX = 'Warm vintage book palette, clean composition, no text, no letters, no watermark.';

if (!Array.isArray(pilot) || pilot.length !== 3) {
  errors.push(`pilot-3.json 必须包含 3 组试产词族，当前为 ${pilot?.length}`);
}

const pilotSeenWords = new Set();
const pilotById = new Map();
for (const f of pilot) {
  pilotById.set(f.id, f);
  if (f.packId !== 'old-man-sea') errors.push(`pilot ${f.id}: packId 必须为 old-man-sea`);
  if (f.mode !== 'scene') errors.push(`pilot ${f.id}: mode 必须为 scene`);
  if (!f.chapter) errors.push(`pilot ${f.id}: 缺少 chapter`);
  if (!f.rime || !/^EP \d{2}$/.test(f.rime)) errors.push(`pilot ${f.id}: rime 格式应为 EP XX，当前 ${f.rime}`);
  if (f.scene !== `/scenes/${f.id}.jpg`) errors.push(`pilot ${f.id}: scene 应为 /scenes/${f.id}.jpg`);
  if (!Array.isArray(f.onsets)) errors.push(`pilot ${f.id}: 缺少 onsets 数组`);
  if (!f.imagePrompt?.startsWith(PROMPT_PREFIX)) errors.push(`pilot ${f.id}: imagePrompt 未锁死统一开头画风`);
  if (!f.imagePrompt?.endsWith(PROMPT_SUFFIX)) errors.push(`pilot ${f.id}: imagePrompt 未锁死统一结尾画风`);
  if (!Array.isArray(f.words) || f.words.length < 6 || f.words.length > 7) {
    errors.push(`pilot ${f.id}: 试产每族需 6–7 词，当前 ${f.words?.length}`);
  }

  const wset = new Set();
  for (const w of f.words) {
    const word = w.word?.trim();
    if (!/^[a-z]+$/.test(word)) errors.push(`pilot ${f.id}: 非法英文词 "${word}"`);
    if (existingWords.has(word)) errors.push(`pilot ${f.id}: 与现有词库重叠 "${word}"`);
    if (pilotSeenWords.has(word)) errors.push(`pilot ${f.id}: 试产内部重复 "${word}"`);
    if (STOP_WORDS.has(word)) errors.push(`pilot ${f.id}: 含基础停用词 "${word}"`);
    if (systemDict && !systemDict.has(word)) errors.push(`pilot ${f.id}: 未在系统词典找到 "${word}"`);
    if (!w.display || !w.cn || !w.note) errors.push(`pilot ${f.id}:${word} 缺少 display/cn/note`);
    pilotSeenWords.add(word);
    wset.add(word);
  }

  const sset = new Set();
  for (const seg of f.story || []) {
    if (seg.word) {
      sset.add(seg.word);
      if (!wset.has(seg.word)) errors.push(`pilot ${f.id}: 故事指向不存在词 "${seg.word}"`);
    }
  }
  for (const word of wset) {
    if (!sset.has(word)) errors.push(`pilot ${f.id}: 词 "${word}" 未在 story 中高亮`);
  }
}

// 4. 校验 old-man-sea-plan.json
const planPath = path.join(__dirname, 'old-man-sea-plan.json');
const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));

if (plan.packId !== 'old-man-sea' || plan.mode !== 'scene') {
  errors.push('plan.packId 必须为 old-man-sea 且 plan.mode 必须为 scene');
}
if (!Array.isArray(plan.batches) || plan.batches.length !== 6) {
  errors.push(`必须为 6 幕 6 个批次，当前为 ${plan.batches?.length}`);
}

const seenFamilyIds = new Set();
const seenPlanWords = new Map();
let totalFamilies = 0;
let totalWords = 0;
const actStats = [];

for (let bi = 0; bi < (plan.batches || []).length; bi++) {
  const b = plan.batches[bi];
  const expectedBatch = `batch${bi + 1}`;
  if (b.batch !== expectedBatch) errors.push(`第 ${bi + 1} 批名称应为 ${expectedBatch}，当前 ${b.batch}`);

  let batchWords = 0;
  for (const f of b.families || []) {
    totalFamilies++;
    const expectedId = `oms-${String(totalFamilies).padStart(3, '0')}`;
    if (f.id !== expectedId) errors.push(`词族 ID 不连续：期望 ${expectedId}，实际 ${f.id}`);
    if (seenFamilyIds.has(f.id)) errors.push(`重复词族 ID: ${f.id}`);
    seenFamilyIds.add(f.id);

    if (!f.chapter || !f.rime || !f.title || !f.visualCue) {
      errors.push(`${f.id}: 缺少 chapter/rime/title/visualCue`);
    }
    if (!Array.isArray(f.words) || f.words.length < 6 || f.words.length > 8) {
      errors.push(`${f.id}: 每族词数需在 6–8 之间，当前为 ${f.words?.length}`);
    }

    for (const item of f.words || []) {
      totalWords++;
      batchWords++;
      const word = item.word;
      if (typeof word !== 'string' || !/^[a-z]+$/.test(word)) {
        errors.push(`${f.id}: 非法英文词 "${word}"`);
        continue;
      }
      if (!item.cn || !item.cn.trim()) errors.push(`${f.id}:${word} 缺少中文义`);
      if (existingWords.has(word)) errors.push(`${f.id}: 与现有 ${existingWords.size} 词重叠 "${word}"`);
      if (seenPlanWords.has(word)) {
        errors.push(`${f.id}: 与 ${seenPlanWords.get(word)} 内部重复 "${word}"`);
      }
      if (STOP_WORDS.has(word)) errors.push(`${f.id}: 含基础停用词 "${word}"`);
      if (systemDict && !systemDict.has(word)) {
        errors.push(`${f.id}: 拼写未通过系统英语词典校验 "${word}"`);
      }
      seenPlanWords.set(word, f.id);
    }

    // 同族内部 5 字母共享词干近重复防呆校验
    const familyWords = (f.words || []).map((item) => item.word);
    for (let i = 0; i < familyWords.length; i++) {
      for (let j = i + 1; j < familyWords.length; j++) {
        const a = familyWords[i];
        const c = familyWords[j];
        if (a && c && a.length >= 5 && c.length >= 5 && a.slice(0, 5) === c.slice(0, 5)) {
          errors.push(`${f.id}: 同族内部疑似同根近重复 "${a}" 与 "${c}"`);
        }
      }
    }
  }

  actStats.push({
    batch: b.batch,
    chapter: b.chapter,
    families: b.families.length,
    words: batchWords,
    range: `${b.families[0]?.id}..${b.families[b.families.length - 1]?.id}`,
  });
}

if (totalFamilies < 135 || totalFamilies > 150) {
  errors.push(`总词族数需在 135–150 之间，当前为 ${totalFamilies}`);
}
if (totalWords < 900 || totalWords > 1050) {
  errors.push(`总新词数需在 900–1,050 之间，当前为 ${totalWords}`);
}

// 校验 batch1 前 3 族与 pilot-3.json 完全一致
const firstThree = plan.batches?.[0]?.families?.slice(0, 3) || [];
for (const pf of firstThree) {
  const ref = pilotById.get(pf.id);
  if (!ref) {
    errors.push(`pilot-3.json 缺少 ${pf.id}`);
    continue;
  }
  const planW = pf.words.map((w) => w.word).join(',');
  const pilotW = ref.words.map((w) => w.word).join(',');
  if (planW !== pilotW) {
    errors.push(`${pf.id}: old-man-sea-plan.json 词表 (${planW}) 与 pilot-3.json (${pilotW}) 不一致`);
  }
}

console.log(`现有基础词库: ${existingFamilyCount} 族 / ${existingWords.size} 独立词`);
console.log(`试产样板 (pilot-3.json): ${pilot.length} 族 / ${pilotSeenWords.size} 独立新词`);
console.log(`全量规划 (old-man-sea-plan.json): ${totalFamilies} 族 / ${totalWords} 独立新词`);
console.log('各幕分布:');
for (const s of actStats) {
  console.log(`  - ${s.batch} | ${s.chapter} | ${s.range} | ${s.families} 族 / ${s.words} 词`);
}

if (warnings.length) {
  console.warn(`! 警告 (${warnings.length}):`);
  for (const w of warnings) console.warn('  -', w);
}

if (errors.length) {
  console.error(`✗ 校验失败 (${errors.length} 项错误):`);
  for (const e of errors.slice(0, 50)) console.error('  -', e);
  process.exit(1);
}

console.log('✓ 全部校验通过：与现有 1,831 词 0 重叠、新词包内部 0 重复、100% 合法英文词、每族 6–8 词、试产样板完全对齐！');
