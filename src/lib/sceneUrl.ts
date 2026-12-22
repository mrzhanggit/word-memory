// 统一解析场景图 URL：把以 "/scenes/" 开头的绝对路径（如 /scenes/ark.jpg）
// 解析到独立插图基址 VITE_SCENE_BASE（若配置），并在远端未同步新图时自动保留本地回退地址。
// 兼容根路径、子路径（GitHub Pages 项目页）与外部存储（Cloudflare Pages / Supabase Storage / CloudStudio）。

/**
 * 返回按优先级排序的场景图候选 URL 列表：
 * 1. 若配置了 VITE_SCENE_BASE 且为 /scenes/... 路径，优先尝试远端 CDN 地址；
 * 2. 自动追加本地 `${BASE_URL}scenes/...` 作为无缝回退（避免本地新生成资产未发布 CDN 时 404）。
 */
export function resolveSceneCandidates(src: string): string[] {
  if (!src) return [];
  // 外链或 data URI 原样返回
  if (/^(https?:)?\/\//.test(src) || src.startsWith('data:')) return [src];

  const base = (import.meta.env?.BASE_URL as string | undefined) || '/'; // Vite 保证以 '/' 结尾
  const localUrl = base + src.replace(/^\//, '');

  const sceneBase = (import.meta.env?.VITE_SCENE_BASE as string | undefined)?.replace(/\/+$/, '');
  if (sceneBase && src.startsWith('/scenes/')) {
    const remoteUrl = sceneBase + '/' + src.replace(/^\/scenes\//, '');
    return remoteUrl === localUrl ? [remoteUrl] : [remoteUrl, localUrl];
  }

  return [localUrl];
}

/** 向后兼容：返回首选场景图 URL */
export function resolveSceneUrl(src: string): string {
  return resolveSceneCandidates(src)[0] ?? src;
}
