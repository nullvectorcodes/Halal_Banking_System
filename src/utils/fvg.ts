import { OHLCV } from './types';

export interface FVG {
  startIndex: number;
  time: number | string;
  top: number;
  bottom: number;
  type: 'bullish' | 'bearish';
  mitigated: boolean;
  mitigationIndex?: number;
}

/**
 * Detects Fair Value Gaps (FVGs) with mitigation tracking.
 * Bullish FVG: Gap between Candle 1 High and Candle 3 Low (price has gapped up)
 * Bearish FVG: Gap between Candle 1 Low and Candle 3 High (price has gapped down)
 *
 * Mitigation: An FVG is considered mitigated when price later trades into the gap zone.
 */
export function detectFVG(data: OHLCV[]): FVG[] {
  const fvgs: FVG[] = [];

  for (let i = 2; i < data.length; i++) {
    const c1 = data[i - 2];
    const c3 = data[i];

    // Bullish FVG: gap up (candle 1 high < candle 3 low)
    if (c1.high < c3.low) {
      const gapSize = c3.low - c1.high;
      const avgPrice = (c1.high + c3.low) / 2;
      // Filter out tiny gaps (less than 0.1% of price)
      if (gapSize / avgPrice < 0.001) continue;

      const fvg: FVG = {
        startIndex: i - 1,
        time: data[i - 1].time,
        top: c3.low,
        bottom: c1.high,
        type: 'bullish',
        mitigated: false,
      };

      // Check mitigation: did price later trade down into this gap?
      for (let j = i + 1; j < data.length; j++) {
        if (data[j].low <= fvg.top) {
          fvg.mitigated = true;
          fvg.mitigationIndex = j;
          break;
        }
      }

      fvgs.push(fvg);
    }
    // Bearish FVG: gap down (candle 1 low > candle 3 high)
    else if (c1.low > c3.high) {
      const gapSize = c1.low - c3.high;
      const avgPrice = (c1.low + c3.high) / 2;
      if (gapSize / avgPrice < 0.001) continue;

      const fvg: FVG = {
        startIndex: i - 1,
        time: data[i - 1].time,
        top: c1.low,
        bottom: c3.high,
        type: 'bearish',
        mitigated: false,
      };

      for (let j = i + 1; j < data.length; j++) {
        if (data[j].high >= fvg.bottom) {
          fvg.mitigated = true;
          fvg.mitigationIndex = j;
          break;
        }
      }

      fvgs.push(fvg);
    }
  }

  return fvgs;
}
