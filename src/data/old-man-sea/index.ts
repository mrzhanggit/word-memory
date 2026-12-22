import type { WordFamily } from '../../types';
import { oldManSeaBatch1 } from './batch1';
import { oldManSeaBatch2 } from './batch2';
import { oldManSeaBatch3 } from './batch3';
import { oldManSeaBatch4 } from './batch4';
import { oldManSeaBatch5 } from './batch5';
import { oldManSeaBatch6 } from './batch6';

/**
 * 《老人与海》进阶词包全量汇总（6 幕 144 组 / 1,008 独立新词）。
 */
export const oldManSeaFamilies: WordFamily[] = [
  ...oldManSeaBatch1,
  ...oldManSeaBatch2,
  ...oldManSeaBatch3,
  ...oldManSeaBatch4,
  ...oldManSeaBatch5,
  ...oldManSeaBatch6,
];
