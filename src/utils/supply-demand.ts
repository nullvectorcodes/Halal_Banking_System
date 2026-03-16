import { OHLCV } from './types';

export interface Zone {
    startTime: number | string;
    endTime: number | string;
    top: number;
    bottom: number;
    type: 'supply' | 'demand';
}

/**
 * Identifies Supply and Demand zones based on strong momentum breakouts.
 * A Supply zone is an origin of a strong bearish move.
 * A Demand zone is an origin of a strong bullish move.
 */
export function detectSupplyDemand(data: OHLCV[], expansionThreshold = 2.0): Zone[] {
    const zones: Zone[] = [];

    if (data.length < 5) return zones;

    // Calculate Average True Range (ATR-ish) for relative momentum logic
    let atr = 0;
    for (let i = 1; i < Math.min(15, data.length); i++) {
        atr += Math.abs(data[i].high - data[i].low);
    }
    atr /= Math.min(14, data.length - 1);

    for (let i = 2; i < data.length - 1; i++) {
        const prevCandle = data[i - 1];
        const currentCandle = data[i];

        const currentBody = Math.abs(currentCandle.close - currentCandle.open);
        const prevBody = Math.abs(prevCandle.close - prevCandle.open);

        // If current candle is a massive expansion compared to ATR and previous body
        if (currentBody > atr * expansionThreshold && currentBody > prevBody * 2) {
            if (currentCandle.close > currentCandle.open) {
                // Bullish Expansion -> The previous candle (or small consolidation) is the Demand Zone
                zones.push({
                    startTime: prevCandle.time,
                    endTime: data[data.length - 1].time, // Zone draws until current end of chart
                    top: Math.max(prevCandle.open, prevCandle.close), // body top
                    bottom: prevCandle.low, // wick bottom
                    type: 'demand'
                });
            } else {
                // Bearish Expansion -> Supply Zone
                zones.push({
                    startTime: prevCandle.time,
                    endTime: data[data.length - 1].time,
                    top: prevCandle.high, // wick top
                    bottom: Math.min(prevCandle.open, prevCandle.close), // body bottom
                    type: 'supply'
                });
            }
        }
    }

    // Deduplicate overlapping zones of the same type
    // (Left as an enhancement for production)

    return zones.slice(-10); // Return the 10 most recent zones to avoid cluttering Chart
}
