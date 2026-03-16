import { OHLCV } from './types';

/**
 * Converts standard OHLCV candlestick data to Heikin-Ashi.
 *
 * Heikin-Ashi formulae (smoothed candles that filter noise):
 *   HA Close = (Open + High + Low + Close) / 4
 *   HA Open  = (prev HA Open + prev HA Close) / 2
 *   HA High  = max(High, HA Open, HA Close)
 *   HA Low   = min(Low, HA Open, HA Close)
 *
 * Traders use HA to identify trend direction more clearly:
 *   - Consecutive green HA candles with no lower wick = strong uptrend
 *   - Consecutive red HA candles with no upper wick = strong downtrend
 *   - Doji-like HA candles with long wicks = indecision / reversal
 */
export function convertToHeikinAshi(data: OHLCV[]): OHLCV[] {
  if (data.length === 0) return [];

  const ha: OHLCV[] = [];

  for (let i = 0; i < data.length; i++) {
    const c = data[i];
    const haClose = (c.open + c.high + c.low + c.close) / 4;

    let haOpen: number;
    if (i === 0) {
      haOpen = (c.open + c.close) / 2;
    } else {
      haOpen = (ha[i - 1].open + ha[i - 1].close) / 2;
    }

    const haHigh = Math.max(c.high, haOpen, haClose);
    const haLow = Math.min(c.low, haOpen, haClose);

    ha.push({
      time: c.time,
      open: haOpen,
      high: haHigh,
      low: haLow,
      close: haClose,
      volume: c.volume,
    });
  }

  return ha;
}
