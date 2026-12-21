// 全局单音轨音频播放器：
// 1. 单词发音、例句朗读、真人原声共享同一通道，绝不重叠播音；
// 2. 单词音频采用三级兜底：自持 MP3 → 有道固定音源 → 浏览器原生 TTS；
// 3. 持久化用户偏好（美音/英音、翻卡自动发音）；
// 4. 支持「全族故事连播」，方便通勤磨耳朵。

import { resolveAudioCandidates, type Accent } from './audioUrl';

const ACCENT_KEY = 'image-vocab-accent';
const AUTOPLAY_KEY = 'image-vocab-autoplay';

type AudioListener = (playingKey: string | null) => void;

let currentAudio: HTMLAudioElement | null = null;
let currentKey: string | null = null;
let sequenceAborted = false;
const listeners = new Set<AudioListener>();

function emit() {
  for (const fn of listeners) fn(currentKey);
}

export function subscribeAudio(listener: AudioListener): () => void {
  listeners.add(listener);
  listener(currentKey);
  return () => {
    listeners.delete(listener);
  };
}

export function getPreferredAccent(): Accent {
  try {
    return localStorage.getItem(ACCENT_KEY) === 'uk' ? 'uk' : 'us';
  } catch {
    return 'us';
  }
}

export function setPreferredAccent(accent: Accent) {
  try {
    localStorage.setItem(ACCENT_KEY, accent);
  } catch {
    /* ignore */
  }
}

export function getAutoPlayPref(): boolean {
  try {
    const v = localStorage.getItem(AUTOPLAY_KEY);
    return v === null ? true : v === '1';
  } catch {
    return true;
  }
}

export function setAutoPlayPref(enabled: boolean) {
  try {
    localStorage.setItem(AUTOPLAY_KEY, enabled ? '1' : '0');
  } catch {
    /* ignore */
  }
}

export function stopAllAudio() {
  sequenceAborted = true;
  if (currentAudio) {
    currentAudio.onended = null;
    currentAudio.onerror = null;
    currentAudio.pause();
    currentAudio = null;
  }
  try {
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  } catch {
    /* ignore */
  }
  if (currentKey !== null) {
    currentKey = null;
    emit();
  }
}

function speakWithTts(text: string, accent: Accent, onDone?: () => void) {
  try {
    if (typeof speechSynthesis === 'undefined') {
      onDone?.();
      return;
    }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = accent === 'uk' ? 'en-GB' : 'en-US';
    u.rate = 0.88;
    u.onend = () => {
      currentKey = null;
      emit();
      onDone?.();
    };
    u.onerror = () => {
      currentKey = null;
      emit();
      onDone?.();
    };
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch {
    currentKey = null;
    emit();
    onDone?.();
  }
}

function playCandidates(
  urls: string[],
  index: number,
  fallbackText: string,
  accent: Accent,
  key: string,
  onDone?: () => void,
) {
  if (typeof Audio === 'undefined' || index >= urls.length) {
    speakWithTts(fallbackText, accent, onDone);
    return;
  }

  try {
    const audio = new Audio(urls[index]);
    audio.preload = 'auto';
    currentAudio = audio;
    currentKey = key;
    emit();

    let settled = false;
    const tryNext = () => {
      if (settled || currentAudio !== audio) return;
      settled = true;
      playCandidates(urls, index + 1, fallbackText, accent, key, onDone);
    };

    audio.onended = () => {
      if (settled || currentAudio !== audio) return;
      settled = true;
      currentAudio = null;
      currentKey = null;
      emit();
      onDone?.();
    };
    audio.onerror = tryNext;

    const p = audio.play();
    if (p && typeof p.catch === 'function') {
      p.catch(tryNext);
    }
  } catch {
    playCandidates(urls, index + 1, fallbackText, accent, key, onDone);
  }
}

/** 朗读单词或英文例句（默认采用用户偏好的美/英口音） */
export function speak(text: string, accent?: Accent, playKey?: string): void {
  const effectiveAccent = accent ?? getPreferredAccent();
  stopAllAudio();
  const candidates = resolveAudioCandidates(text, effectiveAccent);
  const key = playKey ?? `word:${text.trim().toLowerCase()}:${effectiveAccent}`;
  playCandidates(candidates, 0, text, effectiveAccent, key);
}

/** 播放外部真人原声 URL（自动打断正在播放的单词/例句；再次点同一 key 即停止） */
export function toggleExternalAudio(url: string, key: string): void {
  if (currentKey === key) {
    stopAllAudio();
    return;
  }
  stopAllAudio();
  if (typeof Audio === 'undefined') return;
  try {
    const safeUrl = url.replace(/^http:\/\//, 'https://');
    const audio = new Audio(safeUrl);
    currentAudio = audio;
    currentKey = key;
    emit();
    audio.onended = () => {
      if (currentAudio !== audio) return;
      currentAudio = null;
      currentKey = null;
      emit();
    };
    audio.onerror = () => {
      if (currentAudio !== audio) return;
      currentAudio = null;
      currentKey = null;
      emit();
    };
    audio.play().catch(() => {
      if (currentAudio !== audio) return;
      currentAudio = null;
      currentKey = null;
      emit();
    });
  } catch {
    currentKey = null;
    emit();
  }
}

/** 连续播报一族单词（间隔 550ms），支持随时 stopAllAudio() 中断 */
export function playWordSequence(
  words: string[],
  onActiveWord: (word: string | null) => void,
  accent?: Accent,
): void {
  stopAllAudio();
  if (!words.length) return;
  sequenceAborted = false;
  const effectiveAccent = accent ?? getPreferredAccent();

  const step = (idx: number) => {
    if (sequenceAborted || idx >= words.length) {
      onActiveWord(null);
      return;
    }
    const w = words[idx];
    onActiveWord(w);
    const candidates = resolveAudioCandidates(w, effectiveAccent);
    playCandidates(candidates, 0, w, effectiveAccent, `seq:${w}`, () => {
      if (sequenceAborted) {
        onActiveWord(null);
        return;
      }
      setTimeout(() => step(idx + 1), 520);
    });
  };

  step(0);
}
