import { useState } from 'react';
import { ImageOff, Maximize2, X } from 'lucide-react';
import { resolveSceneUrl } from '../lib/sceneUrl';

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
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState(false);

  const resolved = resolveSceneUrl(src);
  const failed = !src || failedSrc === resolved;
  const loaded = loadedSrc === resolved;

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
          src={resolved}
          alt={alt}
          className={`${className} transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-0'}`}
          loading={loading}
          onLoad={() => setLoadedSrc(resolved)}
          onError={() => setFailedSrc(resolved)}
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
