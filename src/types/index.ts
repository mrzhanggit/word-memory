// 词族中的一个单词
export interface FamilyWord {
  word: string;      // 英文单词（小写）
  display: string;   // 展示形式（如 T-BONE）
  cn: string;        // 中文意思
  onset: string;     // Y轴上的词首（如 sp）
  rimePosition?: 'start' | 'end'; // 共同部分在这个单词中的位置
  note?: string;     // 记忆小注
}

// 故事分段：text 为文本，word 非空时该段是“可点亮的剧情词”
export interface StorySegment {
  text: string;
  word?: string; // 对应 FamilyWord.word
}

// 一个词族（X轴Y轴记忆法单元）
export interface WordFamily {
  id: string;          // 'ark'
  rime: string;        // 'ARK' 共同部分（X轴）
  rimePosition?: 'start' | 'end' | 'mixed'; // 共同部分的位置，默认在词尾
  title: string;       // 词族标题
  subtitle: string;    // 一句话剧情简介
  scene: string;       // 场景插画路径
  story: StorySegment[]; // 串联故事（分段）
  onsets: string[];    // Y轴词首列表
  words: FamilyWord[];
  tip: string;         // 记忆诀窍（来自书中）
  color: string;       // 主题色
}

// 字母象形
export interface LetterArt {
  letter: string;
  shape: string;       // 象形含义
  scene: string;       // 书中画面描述
  examples?: string[]; // 关联示例词
}

export interface PictoWord {
  word: string;
  cn: string;
  parts: { ch: string; mark?: string }[]; // 字母拆分，mark 为象形说明
  desc: string;
  familyId?: string; // 若词库中有对应词族，可直接跳转
}

// SRS 记忆阶段
export type MemoryStage = 'new' | 'learning' | 'review' | 'mastered';

// SRS 复习评级
export type ReviewRating = 'again' | 'hard' | 'good';

// 学习进度（完全向后兼容旧版 { seen, correct, wrong, mastered, lastReview } 结构）
export interface WordProgress {
  seen: number;
  correct: number;
  wrong: number;
  mastered: boolean;
  lastReview?: string;
  // SRS 扩展字段
  stage?: MemoryStage;
  intervalDays?: number;
  ease?: number;
  reps?: number;
  lapses?: number;
  dueAt?: string;
  updatedAt?: string;
}

export interface ProgressMap {
  [word: string]: WordProgress;
}

// 每日学习活跃记录（本地时区 YYYY-MM-DD -> 动作数）
export type DailyLog = Record<string, number>;

// 附随 stories 同步的轻量扩展元数据（零 D1 Schema 变更向后兼容）
export interface UserMeta {
  dailyLog: DailyLog;
  bookmarks: string[];
  dailyGoal: number;
  storyUpdatedAt: Record<string, string>;
}
