import { useState } from 'react';
import { ImageOff, Maximize2, X } from 'lucide-react';
import { resolveSceneCandidates } from '../lib/sceneUrl';

interface SceneImageProps {
  src: string;
  alt: string;
  className?: string;
  loading?: 'eager' | 'lazy';
  zoomable?: boolean;
}

export default function SceneImage({
  src,
  alt,
  className = '',
  loading,
  zoomable = false,
}: SceneImageProps) {
  const [attempt, setAttempt] = useState<{ src: string; index: number }>({ src, index: 0 });
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState(false);

  const candidates = resolveSceneCandidates(src);
  const candidateIndex = attempt.src === src ? attempt.index : 0;
  const resolved = candidates[candidateIndex] ?? '';
  const failed = !src || candidateIndex >= candidates.length || !resolved;
  const loaded = Boolean(resolved) && loadedUrl === resolved;

  if (failed) {
    return (
      <div
        className={`min-h-48 surface-soft flex flex-col items-center justify-center gap-2 text-subtle ${className}`}
        role="img"
        aria-label={`${alt}插画暂不可用`}
      >
        <ImageOff className="w-8 h-8" />
        <span className="font-bold text-sm">插画加载中或暂缺</span>
      </div>
    );
  }

  return (
    <>
      <div className="relative w-full h-full">
        {!loaded && <div className="absolute inset-0 surface-soft animate-pulse" aria-hidden="true" />}
        <img
          key={resolved}
          src={resolved}
          alt={alt}
          className={`${className} transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-0'}`}
          loading={loading}
          onLoad={() => setLoadedUrl(resolved)}
          onError={() =>
            setAttempt((prev) => {
              const cur = prev.src === src ? prev.index : 0;
              return { src, index: cur + 1 };
            })
          }
        />
        {zoomable && loaded && (
          <button
            type="button"
            onClick={() => setZoomed(true)}
            aria-label="放大查看场景插画"
            className="absolute bottom-3 right-3 w-10 h-10 rounded-xl bg-black/60 text-white backdrop-blur-xs inline-flex items-center justify-center hover:bg-black/80 transition-colors"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        )}
      </div>

      {zoomed && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomed(false)}
        >
          <button
            type="button"
            onClick={() => setZoomed(false)}
            aria-label="关闭大图"
            className="absolute top-4 right-4 w-11 h-11 rounded-full bg-white/15 text-white inline-flex items-center justify-center hover:bg-white/25"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={resolved}
            alt={alt}
            className="max-w-full max-h-[88vh] rounded-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </>
  );
}
