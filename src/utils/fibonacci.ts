import { OHLCV } from './types';

export interface FibLevel {
  level: number;  // 0, 0.236, 0.382, 0.5, 0.618, 0.786, 1.0, 1.272, 1.618
  price: number;
  label: string;
}

export interface FibonacciResult {
  swingHigh: { time: number | string; price: number; index: number };
  swingLow: { time: number | string; price: number; index: number };
  direction: 'up' | 'down'; // 'up' = swing low before high (retracement from top), 'down' = opposite
  levels: FibLevel[];
}

/**
 * Standard Fibonacci ratios used by professional traders.
 * Derived from the Fibonacci sequence: 1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89...
 * Each ratio represents the relationship between consecutive numbers.
 *
 * Key retracement levels:
 *   0.236 - Shallow retracement (strong trend continues)
 *   0.382 - Common retracement in strong trends
 *   0.5   - Not a true Fibonacci ratio but heavily watched
 *   0.618 - The "golden ratio" — most important retracement level
 *   0.786 - Deep retracement, often last support before full reversal
 *
 * Extension levels:
 *   1.272 - First extension target
 *   1.618 - Golden ratio extension (primary profit target)
 *   2.618 - Extended target for strong momentum
 */
const FIB_RATIOS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1.0, 1.272, 1.618, 2.618];

const FIB_LABELS: Record<number, string> = {
  0: '0%',
  0.236: '23.6%',
  0.382: '38.2%',
  0.5: '50%',
  0.618: '61.8%',
  0.786: '78.6%',
  1: '100%',
  1.272: '127.2%',
  1.618: '161.8%',
  2.618: '261.8%',
};

/**
 * Auto-detect Fibonacci retracement/extension levels from price data.
 *
 * Algorithm:
 * 1. Find the most significant swing high and swing low in the recent data
 * 2. Determine trend direction (which came first — the high or the low)
 * 3. Calculate Fibonacci levels between the swing points
 *
 * The swing detection uses a multi-pass approach:
 * - First pass: find the absolute high and low in the lookback window
 * - Validate: ensure the swing points are separated enough (min 20 bars)
 * - The direction tells us whether we're measuring a retracement from top or bottom
 */
export function calculateFibonacci(data: OHLCV[], lookbackBars = 150): FibonacciResult | null {
  if (data.length < 30) return null;

  const startIdx = Math.max(0, data.length - lookbackBars);
  const slice = data.slice(startIdx);

  // Find absolute high and low in the window
  let highIdx = 0;
  let lowIdx = 0;

  for (let i = 0; i < slice.length; i++) {
    if (slice[i].high > slice[highIdx].high) highIdx = i;
    if (slice[i].low < slice[lowIdx].low) lowIdx = i;
  }

  // Ensure meaningful swing — at least 15 bars apart
  if (Math.abs(highIdx - lowIdx) < 15) return null;

  // Ensure meaningful price range — at least 3% difference
  const range = slice[highIdx].high - slice[lowIdx].low;
  const midPrice = (slice[highIdx].high + slice[lowIdx].low) / 2;
  if (range / midPrice < 0.03) return null;

  const absoluteHighIdx = startIdx + highIdx;
  const absoluteLowIdx = startIdx + lowIdx;

  // Direction: if low came before high, trend was up (measure retracement from top)
  // If high came before low, trend was down (measure retracement from bottom)
  const direction: 'up' | 'down' = lowIdx < highIdx ? 'up' : 'down';

  const swingHigh = {
    time: data[absoluteHighIdx].time,
    price: data[absoluteHighIdx].high,
    index: absoluteHighIdx,
  };
  const swingLow = {
    time: data[absoluteLowIdx].time,
    price: data[absoluteLowIdx].low,
    index: absoluteLowIdx,
  };

  // Calculate Fibonacci levels
  const levels: FibLevel[] = FIB_RATIOS.map(ratio => {
    let price: number;
    if (direction === 'up') {
      // Retracement from the top: 0% = high, 100% = low
      price = swingHigh.price - ratio * range;
    } else {
      // Retracement from the bottom: 0% = low, 100% = high
      price = swingLow.price + ratio * range;
    }
    return {
      level: ratio,
      price,
      label: FIB_LABELS[ratio] || `${(ratio * 100).toFixed(1)}%`,
    };
  });

  return { swingHigh, swingLow, direction, levels };
}
