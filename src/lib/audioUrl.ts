// 统一解析发音音频候选 URL（支持多级降级，彻底消除 404 直接退化本地 TTS 的问题）。

const YOUDAO_VOICE = 'https://dict.youdao.com/dictvoice';

export type Accent = 'us' | 'uk';

/** 生成音频文件名；规则必须与 scripts/fetch-youdao-audio.mjs 保持一致 */
export function audioFileName(text: string, accent: Accent = 'us'): string {
  const safe = text.trim().toLowerCase().replace(/[^a-z0-9-]/g, '_');
  return accent === 'uk' ? `${safe}_uk.mp3` : `${safe}.mp3`;
}

/** 仅英文可发音（有道发音接口对中文返回 500） */
export function isSpeakable(text: string): boolean {
  return /^[a-zA-Z][a-zA-Z\s'’,.!?-]*$/.test(text.trim());
}

/** 返回有道在线发音 URL */
export function resolveYoudaoAudioUrl(text: string, accent: Accent = 'us'): string | null {
  const t = text.trim();
  if (!t || !isSpeakable(t)) return null;
  return `${YOUDAO_VOICE}?audio=${encodeURIComponent(t)}&type=${accent === 'uk' ? 1 : 2}`;
}

/**
 * 返回按优先级排序的音频候选 URL 列表：
 * 1. 远端自持音频（若配置了 VITE_AUDIO_BASE，仅单词）
 * 2. 本地静态音频（`${BASE_URL}audio/...`，作为远端 404 或本地新资产的无缝回退）
 * 3. 有道在线固定发音（高音质真人/固定音源，自持 404 时无缝回退）
 */
export function resolveAudioCandidates(text: string, accent: Accent = 'us'): string[] {
  const t = text.trim();
  if (!t || !isSpeakable(t)) return [];

  const urls: string[] = [];
  const isSingleWord = !/\s/.test(t);
  const envBase = (import.meta.env?.VITE_AUDIO_BASE as string | undefined)?.replace(/\/+$/, '');
  const localBase = ((import.meta.env?.BASE_URL as string | undefined) || '/').replace(/\/+$/, '');

  if (isSingleWord) {
    const file = audioFileName(t, accent);
    const localUrl = `${localBase}/audio/${file}`;
    if (envBase) {
      const remoteUrl = `${envBase}/${file}`;
      urls.push(remoteUrl);
      if (localUrl !== remoteUrl) {
        urls.push(localUrl);
      }
    } else {
      urls.push(localUrl);
    }
  }

  const youdao = resolveYoudaoAudioUrl(t, accent);
  if (youdao) urls.push(youdao);

  return urls;
}

/** 向后兼容导出 */
export function resolveAudioUrl(text: string, accent: Accent = 'us'): string | null {
  return resolveAudioCandidates(text, accent)[0] ?? null;
}
