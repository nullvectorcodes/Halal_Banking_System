import { OHLCV } from './types';

export interface LiquiditySweep {
  time: number | string;
  index: number;
  price: number;           // The level that was swept
  sweepHigh: number;       // How far price went beyond the level
  type: 'buy-side' | 'sell-side'; // buy-side = swept above highs, sell-side = swept below lows
  swingTime: number | string;     // When the original swing formed
  magnitude: number;       // How far beyond the level price wicked (as % of price)
  confirmed: boolean;      // Whether price closed back inside the range
}

interface SwingPoint {
  index: number;
  time: number | string;
  price: number;
  type: 'high' | 'low';
}

/**
 * Detects Liquidity Sweeps (Stop Hunts) using ICT / Smart Money methodology.
 *
 * Core concept:
 * - Retail traders place stop losses above swing highs (for shorts) and below swing lows (for longs)
 * - These stop-loss clusters create "liquidity pools"
 * - Smart money / institutions sweep these pools by pushing price briefly beyond the level
 *   to trigger stops, then reverse direction
 *
 * Detection logic:
 * 1. Identify significant swing highs and swing lows (liquidity pools)
 * 2. A sweep occurs when:
 *    a) Price's wick extends beyond a swing high/low (takes out liquidity)
 *    b) Price then closes back below/above the level (rejection = confirmation)
 *    c) The sweep wick is significant (not just random noise)
 * 3. Buy-side sweep: price wicks above a swing high then closes below it
 *    - Bearish signal (smart money sold into the buy stops)
 * 4. Sell-side sweep: price wicks below a swing low then closes above it
 *    - Bullish signal (smart money bought into the sell stops)
 */
export function detectLiquiditySweeps(data: OHLCV[], swingLookback = 8): LiquiditySweep[] {
  if (data.length < swingLookback * 3) return [];

  const sweeps: LiquiditySweep[] = [];

  // Step 1: Find all significant swing points
  const swings = findSwingPoints(data, swingLookback);

  // Calculate ATR for significance filtering
  const atr = calculateATR(data, 14);

  // Step 2: For each candle after a swing forms, check if it sweeps any swing level
  for (let i = swingLookback + 1; i < data.length; i++) {
    const candle = data[i];
    const candleATR = atr[i] || atr[atr.length - 1];
    if (!candleATR || candleATR <= 0) continue;

    // Check against all prior swing points that formed before this candle
    for (const swing of swings) {
      if (swing.index >= i - 1) continue; // Swing must be older
      if (swing.index < i - 120) continue; // Don't look back too far (120 bars max)

      if (swing.type === 'high') {
        // Buy-side liquidity sweep: price wicks ABOVE the swing high but closes BELOW it
        const sweepAmount = candle.high - swing.price;
        if (sweepAmount > 0 && candle.close < swing.price) {
          const magnitude = sweepAmount / swing.price;
          // Must be significant enough (wick > 0.05% of price) but not too extreme
          if (magnitude > 0.0005 && magnitude < 0.05) {
            // Ensure the wick is meaningful relative to ATR
            if (sweepAmount > candleATR * 0.15) {
              // Check this isn't a duplicate of a recent sweep of the same level
              const alreadySwept = sweeps.some(
                s => s.type === 'buy-side' &&
                     Math.abs(s.price - swing.price) / swing.price < 0.003 &&
                     i - (s.index) < 5
              );
              if (!alreadySwept) {
                sweeps.push({
                  time: candle.time,
                  index: i,
                  price: swing.price,
                  sweepHigh: candle.high,
                  type: 'buy-side',
                  swingTime: swing.time,
                  magnitude,
                  confirmed: true,
                });
              }
            }
          }
        }
      } else {
        // Sell-side liquidity sweep: price wicks BELOW the swing low but closes ABOVE it
        const sweepAmount = swing.price - candle.low;
        if (sweepAmount > 0 && candle.close > swing.price) {
          const magnitude = sweepAmount / swing.price;
          if (magnitude > 0.0005 && magnitude < 0.05) {
            if (sweepAmount > candleATR * 0.15) {
              const alreadySwept = sweeps.some(
                s => s.type === 'sell-side' &&
                     Math.abs(s.price - swing.price) / swing.price < 0.003 &&
                     i - (s.index) < 5
              );
              if (!alreadySwept) {
                sweeps.push({
                  time: candle.time,
                  index: i,
                  price: swing.price,
                  sweepHigh: candle.low,
                  type: 'sell-side',
                  swingTime: swing.time,
                  magnitude,
                  confirmed: true,
                });
              }
            }
          }
        }
      }
    }
  }

  // Return most recent sweeps, sorted by recency
  return sweeps.slice(-15);
}

/**
 * Find swing highs and swing lows with configurable lookback.
 * A swing high is a bar whose high is the highest of `lookback` bars on each side.
 * A swing low is a bar whose low is the lowest of `lookback` bars on each side.
 */
function findSwingPoints(data: OHLCV[], lookback: number): SwingPoint[] {
  const points: SwingPoint[] = [];

  for (let i = lookback; i < data.length - lookback; i++) {
    let isSwingHigh = true;
    let isSwingLow = true;

    for (let j = i - lookback; j <= i + lookback; j++) {
      if (j === i) continue;
      if (data[j].high >= data[i].high) isSwingHigh = false;
      if (data[j].low <= data[i].low) isSwingLow = false;
    }

    if (isSwingHigh) {
      points.push({ index: i, time: data[i].time, price: data[i].high, type: 'high' });
    }
    if (isSwingLow) {
      points.push({ index: i, time: data[i].time, price: data[i].low, type: 'low' });
    }
  }

  return points;
}

/**
 * Calculate ATR (Average True Range) for each bar.
 */
function calculateATR(data: OHLCV[], period: number): number[] {
  const atr: number[] = [];
  const trValues: number[] = [];

  for (let i = 0; i < data.length; i++) {
    let tr: number;
    if (i === 0) {
      tr = data[i].high - data[i].low;
    } else {
      tr = Math.max(
        data[i].high - data[i].low,
        Math.abs(data[i].high - data[i - 1].close),
        Math.abs(data[i].low - data[i - 1].close)
      );
    }
    trValues.push(tr);

    if (i < period - 1) {
      atr.push(0);
    } else if (i === period - 1) {
      const sum = trValues.slice(0, period).reduce((a, b) => a + b, 0);
      atr.push(sum / period);
    } else {
      atr.push((atr[i - 1] * (period - 1) + tr) / period);
    }
  }

  return atr;
}
