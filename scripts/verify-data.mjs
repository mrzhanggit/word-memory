#!/usr/bin/env node
/**
 * 词库与媒体资产自动化体检脚本。
 * 校验：词族 ID 唯一、packId 与 mode 合法性、场景插画 100% 存在、
 * 每个单词在故事中有高亮关联、词典覆盖率、各词包族数/词数统计以及脏数据检查。
 */
import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

async function loadTs(relPath) {
  const built = await esbuild.build({
    entryPoints: [path.join(ROOT, relPath)],
    bundle: true,
    write: false,
    format: 'esm',
  });
  return import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'));
}

const [{ families, totalWordCount }, packsMod] = await Promise.all([
  loadTs('src/data/families.ts'),
  loadTs('src/data/packs.ts'),
]);

const {
  wordPacks,
  packById,
  VALID_FAMILY_MODES,
  getFamilyPackId,
  getFamilyMode,
  getAllPackStats,
} = packsMod;

const validModeSet = new Set(VALID_FAMILY_MODES);

const sceneDir = path.join(ROOT, 'public/scenes');
const scenes = new Set(
  fs.existsSync(sceneDir) ? fs.readdirSync(sceneDir).filter((f) => !f.startsWith('.')) : [],
);

const dictPath = path.join(ROOT, 'public/dictionary.json');
const dict = fs.existsSync(dictPath) ? JSON.parse(fs.readFileSync(dictPath, 'utf8')) : {};

const errors = [];
const warnings = [];
const seenFamilyIds = new Set();
const uniqueWords = new Set();

for (const f of families) {
  if (seenFamilyIds.has(f.id)) errors.push(`重复词族 ID: ${f.id}`);
  seenFamilyIds.add(f.id);

  // 校验 packId 与 mode 合法性
  const resolvedPackId = getFamilyPackId(f);
  if (!packById.has(resolvedPackId)) {
    errors.push(`非法词包 packId: ${f.id} -> ${f.packId}`);
  }
  if (f.mode !== undefined && !validModeSet.has(f.mode)) {
    errors.push(`非法成族模式 mode: ${f.id} -> ${f.mode}`);
  } else {
    const resolvedMode = getFamilyMode(f);
    if (!validModeSet.has(resolvedMode)) {
      errors.push(`解析后的成族模式非法: ${f.id} -> ${resolvedMode}`);
    }
  }

  if (!f.scene) {
    errors.push(`词族缺少场景图: ${f.id}`);
  } else {
    const file = f.scene.replace(/^\/scenes\//, '');
    if (!scenes.has(file)) errors.push(`场景图文件不存在: ${f.id} -> ${file}`);
  }

  if (!f.words.length) errors.push(`空词族: ${f.id}`);

  const wordSet = new Set();
  for (const w of f.words) {
    if (wordSet.has(w.word)) errors.push(`同族重复词: ${f.id}:${w.word}`);
    wordSet.add(w.word);
    uniqueWords.add(w.word.trim().toLowerCase());
  }

  const storyWords = new Set();
  for (const seg of f.story) {
    if (seg.word) {
      storyWords.add(seg.word);
      if (!wordSet.has(seg.word)) errors.push(`故事指向不存在的词: ${f.id}:${seg.word}`);
    }
  }
  for (const w of f.words) {
    if (!storyWords.has(w.word)) errors.push(`单词未在故事中关联高亮: ${f.id}:${w.word}`);
  }
}

const dictCovered = [...uniqueWords].filter((w) => dict[w]).length;
const dictPct = uniqueWords.size ? ((dictCovered / uniqueWords.size) * 100).toFixed(1) : '0.0';
if (Number(dictPct) < 90) {
  warnings.push(`词典覆盖率偏低: ${dictCovered}/${uniqueWords.size} (${dictPct}%)`);
}

const packStats = getAllPackStats(families);

console.log(
  `✓ 总计：词族 ${families.length} | 词位 ${totalWordCount} | 独立词 ${uniqueWords.size} | 词典覆盖 ${dictCovered}/${uniqueWords.size} (${dictPct}%)`,
);
for (const pack of wordPacks) {
  const st = packStats[pack.id];
  console.log(
    `  · [${pack.id}] ${pack.name} (${pack.mode}): ${st.familyCount} 组 | ${st.wordSlotCount} 词位 | ${st.uniqueWordCount} 独立词`,
  );
}
if (warnings.length) {
  console.warn(`! 警告 (${warnings.length}):`);
  for (const w of warnings) console.warn('  -', w);
}
if (errors.length) {
  console.error(`✗ 严重错误 (${errors.length}):`);
  for (const e of errors.slice(0, 30)) console.error('  -', e);
  process.exit(1);
}
console.log('✓ 全部数据完整性校验通过');
