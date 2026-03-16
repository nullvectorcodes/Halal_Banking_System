import { OHLCV } from './types';

export interface OrderBlock {
  time: number | string;
  top: number;
  bottom: number;
  type: 'bullish' | 'bearish';
  strength: number;
}

/**
 * Detects Order Blocks — the last opposing candle before a strong impulse move.
 * Bullish OB: Last bearish candle before a strong bullish impulse
 * Bearish OB: Last bullish candle before a strong bearish impulse
 */
export function detectOrderBlocks(data: OHLCV[]): OrderBlock[] {
  const blocks: OrderBlock[] = [];
  if (data.length < 10) return blocks;

  // Calculate ATR for context
  let atr = 0;
  for (let i = 1; i < Math.min(20, data.length); i++) {
    const tr = Math.max(
      data[i].high - data[i].low,
      Math.abs(data[i].high - data[i - 1].close),
      Math.abs(data[i].low - data[i - 1].close)
    );
    atr += tr;
  }
  atr /= Math.min(19, data.length - 1);

  for (let i = 3; i < data.length - 1; i++) {
    const prev = data[i - 1];
    const curr = data[i];
    const next = data[i + 1];

    const currBody = Math.abs(curr.close - curr.open);
    const prevBody = Math.abs(prev.close - prev.open);

    // Strong impulse: current candle body > 1.5x ATR
    if (currBody < atr * 1.5) continue;

    // Bullish impulse after bearish candle
    if (curr.close > curr.open && prev.close < prev.open) {
      // Confirm: next candle continues bullish or holds
      if (next.close > prev.open) {
        blocks.push({
          time: prev.time,
          top: Math.max(prev.open, prev.close),
          bottom: prev.low,
          type: 'bullish',
          strength: Math.min(3, Math.round(currBody / atr)),
        });
      }
    }
    // Bearish impulse after bullish candle
    else if (curr.close < curr.open && prev.close > prev.open) {
      if (next.close < prev.open) {
        blocks.push({
          time: prev.time,
          top: prev.high,
          bottom: Math.min(prev.open, prev.close),
          type: 'bearish',
          strength: Math.min(3, Math.round(currBody / atr)),
        });
      }
    }
  }

  // Return most recent blocks, prioritize unmitigated ones
  return blocks.slice(-8);
}
