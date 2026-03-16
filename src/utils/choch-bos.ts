import { OHLCV } from './types';

export interface SwingPoint {
  index: number;
  time: number | string;
  price: number;
  type: 'high' | 'low';
}

export interface StructureBreak {
  time: number | string;
  index: number;
  price: number;          // price level that was broken
  breakPrice: number;     // price at which the break occurred
  type: 'choch' | 'bos';
  direction: 'bullish' | 'bearish';
  swingTime: number | string; // time of the swing point that was broken
}

/**
 * Detect swing highs and swing lows using a lookback window.
 */
function findSwingPoints(data: OHLCV[], leftBars = 5, rightBars = 5): SwingPoint[] {
  const swings: SwingPoint[] = [];
  if (data.length < leftBars + rightBars + 1) return swings;

  for (let i = leftBars; i < data.length - rightBars; i++) {
    let isSwingHigh = true;
    let isSwingLow = true;

    for (let j = i - leftBars; j <= i + rightBars; j++) {
      if (j === i) continue;
      if (data[j].high >= data[i].high) isSwingHigh = false;
      if (data[j].low <= data[i].low) isSwingLow = false;
    }

    if (isSwingHigh) {
      swings.push({ index: i, time: data[i].time, price: data[i].high, type: 'high' });
    }
    if (isSwingLow) {
      swings.push({ index: i, time: data[i].time, price: data[i].low, type: 'low' });
    }
  }

  return swings;
}

/**
 * Detect Change of Character (CHoCH) and Break of Structure (BOS).
 *
 * Market structure logic:
 * - In an uptrend (HH + HL): breaking a higher low = CHoCH (trend reversal signal)
 * - In a downtrend (LL + LH): breaking a lower high = CHoCH (trend reversal signal)
 * - In an uptrend: breaking a higher high = BOS (trend continuation)
 * - In a downtrend: breaking a lower low = BOS (trend continuation)
 *
 * CHoCH = first sign of potential trend change
 * BOS = confirmation of existing trend continuation
 */
export function detectCHoCHBOS(data: OHLCV[], leftBars = 5, rightBars = 3): StructureBreak[] {
  const breaks: StructureBreak[] = [];
  if (data.length < 30) return breaks;

  const swings = findSwingPoints(data, leftBars, rightBars);
  if (swings.length < 4) return breaks;

  // Track the last two swing highs and swing lows
  let lastSwingHigh: SwingPoint | null = null;
  let prevSwingHigh: SwingPoint | null = null;
  let lastSwingLow: SwingPoint | null = null;
  let prevSwingLow: SwingPoint | null = null;

  // Track current trend: 'up', 'down', or 'unknown'
  let trend: 'up' | 'down' | 'unknown' = 'unknown';

  for (const swing of swings) {
    if (swing.type === 'high') {
      prevSwingHigh = lastSwingHigh;
      lastSwingHigh = swing;

      // Determine trend from swings
      if (prevSwingHigh && lastSwingHigh.price > prevSwingHigh.price) {
        if (trend === 'up') {
          // Already uptrend — this is a higher high
        } else {
          trend = 'up';
        }
      }
    } else {
      prevSwingLow = lastSwingLow;
      lastSwingLow = swing;

      if (prevSwingLow && lastSwingLow.price < prevSwingLow.price) {
        if (trend === 'down') {
          // Already downtrend — this is a lower low
        } else {
          trend = 'down';
        }
      }
    }
  }

  // Now scan candles for structure breaks after swings are established
  // We need to iterate through data and check if price breaks swing levels
  const swingHighs: SwingPoint[] = swings.filter(s => s.type === 'high');
  const swingLows: SwingPoint[] = swings.filter(s => s.type === 'low');

  // Track structure for real-time detection
  let currentTrend: 'up' | 'down' | 'unknown' = 'unknown';
  let recentHighs: SwingPoint[] = [];
  let recentLows: SwingPoint[] = [];

  let swingIdx = 0;

  for (let i = 0; i < data.length; i++) {
    // Add any swings at this index
    while (swingIdx < swings.length && swings[swingIdx].index <= i) {
      const sw = swings[swingIdx];
      if (sw.type === 'high') {
        recentHighs.push(sw);
        if (recentHighs.length > 4) recentHighs.shift();
      } else {
        recentLows.push(sw);
        if (recentLows.length > 4) recentLows.shift();
      }
      swingIdx++;
    }

    if (recentHighs.length < 2 || recentLows.length < 2) continue;

    const lastHigh = recentHighs[recentHighs.length - 1];
    const prevHigh = recentHighs[recentHighs.length - 2];
    const lastLow = recentLows[recentLows.length - 1];
    const prevLow = recentLows[recentLows.length - 2];

    // Determine current trend from swing structure
    const isHH = lastHigh.price > prevHigh.price;
    const isHL = lastLow.price > prevLow.price;
    const isLL = lastLow.price < prevLow.price;
    const isLH = lastHigh.price < prevHigh.price;

    if (isHH && isHL) currentTrend = 'up';
    else if (isLL && isLH) currentTrend = 'down';

    // Check for breaks
    const candle = data[i];

    if (currentTrend === 'up' && lastLow.index < i) {
      // In uptrend, if price breaks below the last swing low → CHoCH (bearish)
      if (candle.close < lastLow.price && i > lastLow.index + 1) {
        // Only add if we don't already have a recent break at similar price
        const alreadyDetected = breaks.some(
          b => Math.abs(b.price - lastLow.price) / lastLow.price < 0.002 && b.type === 'choch'
        );
        if (!alreadyDetected) {
          breaks.push({
            time: candle.time,
            index: i,
            price: lastLow.price,
            breakPrice: candle.close,
            type: 'choch',
            direction: 'bearish',
            swingTime: lastLow.time,
          });
          currentTrend = 'down';
        }
      }

      // In uptrend, if price breaks above the last swing high → BOS (bullish)
      if (candle.close > lastHigh.price && i > lastHigh.index + 1) {
        const alreadyDetected = breaks.some(
          b => Math.abs(b.price - lastHigh.price) / lastHigh.price < 0.002 && b.type === 'bos'
        );
        if (!alreadyDetected) {
          breaks.push({
            time: candle.time,
            index: i,
            price: lastHigh.price,
            breakPrice: candle.close,
            type: 'bos',
            direction: 'bullish',
            swingTime: lastHigh.time,
          });
        }
      }
    }

    if (currentTrend === 'down' && lastHigh.index < i) {
      // In downtrend, if price breaks above last swing high → CHoCH (bullish)
      if (candle.close > lastHigh.price && i > lastHigh.index + 1) {
        const alreadyDetected = breaks.some(
          b => Math.abs(b.price - lastHigh.price) / lastHigh.price < 0.002 && b.type === 'choch'
        );
        if (!alreadyDetected) {
          breaks.push({
            time: candle.time,
            index: i,
            price: lastHigh.price,
            breakPrice: candle.close,
            type: 'choch',
            direction: 'bullish',
            swingTime: lastHigh.time,
          });
          currentTrend = 'up';
        }
      }

      // In downtrend, if price breaks below last swing low → BOS (bearish)
      if (candle.close < lastLow.price && i > lastLow.index + 1) {
        const alreadyDetected = breaks.some(
          b => Math.abs(b.price - lastLow.price) / lastLow.price < 0.002 && b.type === 'bos'
        );
        if (!alreadyDetected) {
          breaks.push({
            time: candle.time,
            index: i,
            price: lastLow.price,
            breakPrice: candle.close,
            type: 'bos',
            direction: 'bearish',
            swingTime: lastLow.time,
          });
        }
      }
    }
  }

  // Return most recent breaks to avoid clutter
  return breaks.slice(-12);
}
