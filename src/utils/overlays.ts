import { OHLCV } from './types';

/**
 * Exponential Moving Average calculation
 */
function ema(values: number[], period: number): (number | null)[] {
  const result: (number | null)[] = [];
  const k = 2 / (period + 1);

  let prevEma: number | null = null;
  for (let i = 0; i < values.length; i++) {
    if (i < period - 1) {
      result.push(null);
      continue;
    }
    if (prevEma === null) {
      // Seed with SMA
      let sum = 0;
      for (let j = i - period + 1; j <= i; j++) sum += values[j];
      prevEma = sum / period;
    } else {
      prevEma = values[i] * k + prevEma * (1 - k);
    }
    result.push(prevEma);
  }
  return result;
}

/**
 * Calculate EMA series for multiple periods
 */
export function calculateEMA(data: OHLCV[], periods: number[] = [20, 50, 200]) {
  const closes = data.map(d => d.close);

  return periods.map(period => ({
    period,
    data: ema(closes, period)
      .map((val, i) => val !== null ? { time: data[i].time, value: val } : null)
      .filter(Boolean) as { time: number | string; value: number }[],
  }));
}

/**
 * VWAP (Volume Weighted Average Price) — resets daily for intraday, cumulative for daily+
 */
export function calculateVWAP(data: OHLCV[]) {
  const vwapData: { time: number | string; value: number }[] = [];
  let cumVol = 0;
  let cumTP = 0;

  for (let i = 0; i < data.length; i++) {
    const tp = (data[i].high + data[i].low + data[i].close) / 3;
    cumVol += data[i].volume;
    cumTP += tp * data[i].volume;

    if (cumVol > 0) {
      vwapData.push({ time: data[i].time, value: cumTP / cumVol });
    }
  }

  return vwapData;
}

/**
 * Bollinger Bands (20-period SMA ± 2 standard deviations)
 */
export function calculateBollingerBands(data: OHLCV[], period = 20, stdDevMultiplier = 2) {
  const closes = data.map(d => d.close);
  const upper: { time: number | string; value: number }[] = [];
  const middle: { time: number | string; value: number }[] = [];
  const lower: { time: number | string; value: number }[] = [];

  for (let i = period - 1; i < closes.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += closes[j];
    const sma = sum / period;

    let variance = 0;
    for (let j = i - period + 1; j <= i; j++) variance += (closes[j] - sma) ** 2;
    const stdDev = Math.sqrt(variance / period);

    const time = data[i].time;
    upper.push({ time, value: sma + stdDev * stdDevMultiplier });
    middle.push({ time, value: sma });
    lower.push({ time, value: sma - stdDev * stdDevMultiplier });
  }

  return { upper, middle, lower };
}
