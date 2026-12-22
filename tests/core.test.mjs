import test from 'node:test';
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

async function loadTs(relPath, env = { BASE_URL: '/' }) {
  const built = await esbuild.build({
    entryPoints: [path.join(ROOT, relPath)],
    bundle: true,
    write: false,
    format: 'esm',
    define: { 'import.meta.env': JSON.stringify(env) },
  });
  return import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'));
}

const srs = await loadTs('src/lib/srs.ts');
const fmt = await loadTs('src/lib/format.ts');
const audioUrl = await loadTs('src/lib/audioUrl.ts');
const audioUrlWithCdn = await loadTs('src/lib/audioUrl.ts', {
  BASE_URL: '/',
  VITE_AUDIO_BASE: 'https://assets.example.com/audio',
});
const sceneUrl = await loadTs('src/lib/sceneUrl.ts');
const sceneUrlWithCdn = await loadTs('src/lib/sceneUrl.ts', {
  BASE_URL: '/',
  VITE_SCENE_BASE: 'https://assets.example.com/scenes',
});
const packs = await loadTs('src/data/packs.ts');
const familiesMod = await loadTs('src/data/families.ts');

test('SRS scheduleReview: progresses learning -> mastered and resets on lapse', () => {
  const t0 = Date.UTC(2026, 5, 1, 10, 0, 0);
  const r1 = srs.scheduleReview(undefined, 'good', t0);
  assert.equal(r1.reps, 1);
  assert.equal(r1.intervalDays, 1);
  assert.equal(r1.mastered, false);

  const r2 = srs.scheduleReview(r1, 'good', t0 + 86400000);
  assert.equal(r2.reps, 2);
  assert.equal(r2.intervalDays, 3);
  assert.equal(r2.mastered, true);

  // 答错后应降级，不再保持 mastered
  const r3 = srs.scheduleReview(r2, 'again', t0 + 4 * 86400000);
  assert.equal(r3.reps, 0);
  assert.equal(r3.mastered, false);
  assert.equal(r3.lapses, 1);
  assert.equal(r3.intervalDays, 0);
});

test('SRS mergeWordProgress: newer lapse overrides stale cloud mastered=true', () => {
  const olderMastered = {
    seen: 3,
    correct: 3,
    wrong: 0,
    mastered: true,
    reps: 3,
    intervalDays: 7,
    lastReview: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
  };
  const newerForgot = {
    seen: 4,
    correct: 3,
    wrong: 1,
    mastered: false,
    reps: 0,
    lapses: 1,
    intervalDays: 0,
    lastReview: '2026-06-05T00:00:00.000Z',
    updatedAt: '2026-06-05T00:00:00.000Z',
  };
  const merged = srs.mergeWordProgress(newerForgot, olderMastered);
  assert.equal(merged.mastered, false);
  assert.equal(merged.reps, 0);
  assert.equal(merged.seen, 4);
  assert.equal(merged.wrong, 1);
});

test('SRS computeStreak: accurately counts consecutive local days', () => {
  const log = {
    '2026-06-01': 5,
    '2026-06-02': 3,
    '2026-06-03': 8,
    '2026-06-05': 2,
    '2026-06-06': 4,
  };
  const today = new Date(2026, 5, 6, 12, 0, 0);
  const res = srs.computeStreak(log, today);
  assert.equal(res.current, 2);
  assert.equal(res.best, 3);
  assert.equal(res.totalDays, 5);
});

test('format splitWordMatrix: handles prefix, suffix, and compound words cleanly', () => {
  const beeFam = { rime: 'BEE', rimePosition: 'end' };
  const beef = fmt.splitWordMatrix({ word: 'beef', display: 'BEEF', cn: '牛肉', onset: 'b+f' }, beeFam);
  assert.deepEqual({ left: beef.left, right: beef.right, leftIsRime: beef.leftIsRime }, { left: 'BEE', right: 'F', leftIsRime: true });

  const arkFam = { rime: 'ARK', rimePosition: 'end' };
  const spark = fmt.splitWordMatrix({ word: 'spark', display: 'SPARK', cn: '火星子', onset: 'sp' }, arkFam);
  assert.deepEqual({ left: spark.left, right: spark.right, rightIsRime: spark.rightIsRime }, { left: 'SP', right: 'ARK', rightIsRime: true });

  const ownFam = { rime: 'OWN', rimePosition: 'end' };
  const downtown = fmt.splitWordMatrix({ word: 'downtown', display: 'DOWNTOWN', cn: '商业区', onset: 'd+t' }, ownFam);
  assert.equal(downtown.left, 'DOWNT');
  assert.equal(downtown.right, 'OWN');
});

test('format isSpellMatch: supports phrases with spaces like weed out', () => {
  assert.equal(fmt.isSpellMatch('weed out', 'weed out'), true);
  assert.equal(fmt.isSpellMatch('WEEDOUT', 'weed out'), true);
  assert.equal(fmt.isSpellMatch('t-bone', 'tbone'), true);
  assert.equal(fmt.isSpellMatch('shark', 'bark'), false);
});

test('format segmentCustomStory: highlights words from user custom story', () => {
  const fam = {
    story: [
      { text: '一只' },
      { text: '云雀', word: 'lark' },
      { text: '遇到' },
      { text: '鲨鱼', word: 'shark' },
    ],
    words: [
      { word: 'lark', display: 'LARK', cn: '云雀', onset: 'l' },
      { word: 'shark', display: 'SHARK', cn: '鲨鱼', onset: 'sh' },
    ],
  };
  const segs = fmt.segmentCustomStory('我家阳台的云雀竟然钓到一条鲨鱼。', fam);
  assert.deepEqual(
    segs.filter((s) => s.word).map((s) => s.word),
    ['lark', 'shark'],
  );
});

test('audioUrl resolveAudioCandidates: returns local/self-hosted first then Youdao fallback', () => {
  const urls = audioUrl.resolveAudioCandidates('shark', 'us');
  assert.equal(urls.length, 2);
  assert.ok(urls[0].endsWith('/audio/shark.mp3'));
  assert.ok(urls[1].startsWith('https://dict.youdao.com/dictvoice?'));

  // Multi-word phrase skips single-word MP3 and goes straight to Youdao
  const sentenceUrls = audioUrl.resolveAudioCandidates('weed out', 'uk');
  assert.equal(sentenceUrls.length, 1);
  assert.ok(sentenceUrls[0].includes('type=1'));

  // With VITE_AUDIO_BASE configured: remote CDN -> local /audio fallback -> Youdao
  const cdnAudio = audioUrlWithCdn.resolveAudioCandidates('skiff', 'uk');
  assert.equal(cdnAudio.length, 3);
  assert.equal(cdnAudio[0], 'https://assets.example.com/audio/skiff_uk.mp3');
  assert.equal(cdnAudio[1], '/audio/skiff_uk.mp3');
  assert.ok(cdnAudio[2].startsWith('https://dict.youdao.com/dictvoice?'));
});

test('sceneUrl resolveSceneCandidates: falls back to local /scenes when VITE_SCENE_BASE is configured', () => {
  assert.deepEqual(sceneUrl.resolveSceneCandidates('/scenes/oms-001.jpg'), ['/scenes/oms-001.jpg']);
  assert.deepEqual(sceneUrlWithCdn.resolveSceneCandidates('/scenes/oms-001.jpg'), [
    'https://assets.example.com/scenes/oms-001.jpg',
    '/scenes/oms-001.jpg',
  ]);
  assert.deepEqual(sceneUrlWithCdn.resolveSceneCandidates('https://cdn.example.com/a.jpg'), [
    'https://cdn.example.com/a.jpg',
  ]);
  assert.deepEqual(sceneUrlWithCdn.resolveSceneCandidates(''), []);
});

test('SRS normalizeWordProgress & mergeStoriesWithMeta: upgrades legacy records and respects newer story timestamps', () => {
  const legacy = srs.normalizeWordProgress({ seen: 5, correct: 4, wrong: 1, mastered: true, lastReview: '2026-06-01T00:00:00.000Z' });
  assert.equal(legacy.stage, 'mastered');
  assert.equal(legacy.intervalDays, 7);
  assert.equal(legacy.reps, 4);

  const merged = srs.mergeStoriesWithMeta(
    { ark: '本地新故事', ook: '旧故事' },
    { ark: '2026-06-10T00:00:00.000Z', ook: '2026-06-01T00:00:00.000Z' },
    { ark: '云端旧故事', ook: '云端新故事', __meta__: '{}' },
    { ark: '2026-06-05T00:00:00.000Z', ook: '2026-06-08T00:00:00.000Z' },
  );
  assert.equal(merged.stories.ark, '本地新故事');
  assert.equal(merged.stories.ook, '云端新故事');
  assert.equal(merged.stories.__meta__, undefined);
});

test('formatRimeLabel & formatFamilyBadge: adapts across rime, root, and scene modes', () => {
  // rime 模式保持 100% 向后兼容
  assert.equal(fmt.formatRimeLabel({ rime: 'ARK' }), '-ARK');
  assert.equal(fmt.formatRimeLabel({ rime: 'BEE', rimePosition: 'start' }), 'BEE-');
  assert.equal(fmt.formatRimeLabel({ rime: 'PORT', rimePosition: 'mixed' }), 'PORT');
  assert.equal(fmt.formatFamilyBadge({ rime: 'ARK' }), '-ARK 家族');

  // root 模式支持居中/词首/词尾词根
  assert.equal(fmt.formatRimeLabel({ rime: 'SPECT', mode: 'root' }), 'SPECT');
  assert.equal(fmt.formatRimeLabel({ rime: 'PRE', mode: 'root', rimePosition: 'start' }), 'PRE-');
  assert.equal(fmt.formatRimeLabel({ rime: 'PORT', mode: 'root', rimePosition: 'end' }), '-PORT');
  assert.equal(fmt.formatFamilyBadge({ rime: 'SPECT', mode: 'root' }), 'SPECT 词根');

  // scene 模式不硬套伪韵脚连字符，直接输出干净章节/剧集标签
  assert.equal(fmt.formatRimeLabel({ rime: 'EP 01', mode: 'scene' }), 'EP 01');
  assert.equal(fmt.formatRimeLabel({ rime: 'EP 02', packId: 'old-man-sea' }), 'EP 02');
  assert.equal(fmt.formatFamilyBadge({ rime: 'EP 01', mode: 'scene' }), 'EP 01');
  assert.equal(
    fmt.formatFamilyBadge(
      { rime: 'EP 01', mode: 'scene', chapter: '第一幕 · 破晓启航' },
      { withChapter: true },
    ),
    'EP 01 · 第一幕 · 破晓启航',
  );
});

test('splitWordRoot: highlights shared root cleanly inside words', () => {
  const inspect = fmt.splitWordRoot({ display: 'INSPECT' }, { rime: 'SPECT' });
  assert.deepEqual(inspect, { before: 'IN', match: 'SPECT', after: '', matched: true });

  const perspective = fmt.splitWordRoot({ display: 'PERSPECTIVE' }, { rime: 'SPECT' });
  assert.deepEqual(perspective, { before: 'PER', match: 'SPECT', after: 'IVE', matched: true });

  const fallback = fmt.splitWordRoot({ display: 'HARPOON' }, { rime: 'SPECT' });
  assert.deepEqual(fallback, { before: 'HARPOON', match: '', after: '', matched: false });
});

test('packs helpers: resolve defaults, filter packs, and compute stats accurately', () => {
  const sample = [
    {
      id: 'ark',
      rime: 'ARK',
      words: [{ word: 'lark' }, { word: 'shark' }],
    },
    {
      id: 'oms-001',
      rime: 'EP 01',
      packId: 'old-man-sea',
      mode: 'scene',
      words: [{ word: 'skiff' }, { word: 'harpoon' }, { word: 'marlin' }],
    },
  ];

  // 向后兼容：旧族默认 classic + rime
  assert.equal(packs.getFamilyPackId(sample[0]), 'classic');
  assert.equal(packs.getFamilyMode(sample[0]), 'rime');

  // 新词包：支持显式 mode 与词包继承 mode
  assert.equal(packs.getFamilyPackId(sample[1]), 'old-man-sea');
  assert.equal(packs.getFamilyMode(sample[1]), 'scene');
  assert.equal(packs.getFamilyMode({ packId: 'old-man-sea' }), 'scene');

  assert.equal(packs.filterFamiliesByPack(sample, 'all').length, 2);
  assert.equal(packs.filterFamiliesByPack(sample, 'classic').length, 1);
  assert.equal(packs.filterFamiliesByPack(sample, 'old-man-sea').length, 1);

  const allStats = packs.getAllPackStats(sample);
  assert.equal(allStats.all.familyCount, 2);
  assert.equal(allStats.all.uniqueWordCount, 5);
  assert.equal(allStats.classic.familyCount, 1);
  assert.equal(allStats['old-man-sea'].familyCount, 1);
  assert.equal(allStats['old-man-sea'].uniqueWordCount, 3);

  assert.equal(packs.isValidPackId('all'), true);
  assert.equal(packs.isValidPackId('classic'), true);
  assert.equal(packs.isValidPackId('old-man-sea'), true);
  assert.equal(packs.isValidPackId('non-existent'), false);
});

test('families backward compatibility: classic 378 families stay intact with default packId/mode', () => {
  assert.ok(familiesMod.families.length >= 378);
  const classicList = packs.filterFamiliesByPack(familiesMod.families, 'classic');
  assert.equal(classicList.length, 378);
  assert.equal(packs.getFamilyMode(classicList[0]), 'rime');
  assert.equal(familiesMod.allWords.length, familiesMod.totalWordCount);
  assert.equal(familiesMod.allWords[0].packId, 'classic');
  assert.equal(familiesMod.allWords[0].mode, 'rime');
});
