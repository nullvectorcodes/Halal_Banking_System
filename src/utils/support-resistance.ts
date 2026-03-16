import { OHLCV } from './types';

export interface Level {
  price: number;
  type: 'support' | 'resistance';
  strength: number;
  touches: number;
}

/**
 * Identifies pivot highs and lows over a specific window.
 * Clusters proximate levels and ranks by strength + proximity to current price.
 */
export function calculateSupportResistance(data: OHLCV[], leftBars = 10, rightBars = 10): Level[] {
  const levels: Level[] = [];

  if (data.length < leftBars + rightBars + 1) return levels;

  const currentPrice = data[data.length - 1].close;

  for (let i = leftBars; i < data.length - rightBars; i++) {
    let isPivotHigh = true;
    let isPivotLow = true;

    for (let j = i - leftBars; j <= i + rightBars; j++) {
      if (j === i) continue;
      if (data[j].high >= data[i].high) isPivotHigh = false;
      if (data[j].low <= data[i].low) isPivotLow = false;
    }

    if (isPivotHigh) {
      levels.push({ price: data[i].high, type: 'resistance', strength: 1, touches: 1 });
    }
    if (isPivotLow) {
      levels.push({ price: data[i].low, type: 'support', strength: 1, touches: 1 });
    }
  }

  // Cluster proximate levels (1% tolerance)
  const threshold = currentPrice * 0.01;
  const clustered: Level[] = [];

  for (const level of levels) {
    const existing = clustered.find(
      (c) => Math.abs(c.price - level.price) < threshold
    );
    if (existing) {
      existing.touches += 1;
      existing.strength += 1;
      existing.price = (existing.price * (existing.strength - 1) + level.price) / existing.strength;
      // If a level has both support and resistance touches, classify by position relative to price
      if (existing.type !== level.type) {
        existing.type = existing.price > currentPrice ? 'resistance' : 'support';
      }
    } else {
      clustered.push({ ...level });
    }
  }

  // Score by strength and proximity to current price
  const scored = clustered.map(l => ({
    ...l,
    score: l.strength * (1 / (1 + Math.abs(l.price - currentPrice) / currentPrice)),
  }));

  // Classify correctly based on current price
  scored.forEach(l => {
    l.type = l.price > currentPrice ? 'resistance' : 'support';
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map(({ score, ...rest }) => rest);
}
