import { OHLCV } from './types';

export interface Trendline {
    time1: number | string;
    price1: number;
    time2: number | string;
    price2: number;
    type: 'uptrend' | 'downtrend';
}

/**
 * Approximates basic trendlines by connecting significant pivot lows (uptrends) and highs (downtrends).
 */
export function calculateTrendlines(data: OHLCV[]): Trendline[] {
    const trendlines: Trendline[] = [];
    if (data.length < 50) return trendlines;

    // Simple logic to find latest major pivot high and connect to another pivot high
    const findPivots = (type: 'high' | 'low') => {
        const pivots = [];
        for (let i = 10; i < data.length - 10; i++) {
            let isPivot = true;
            for (let j = i - 5; j <= i + 5; j++) {
                if (j === i) continue;
                if (type === 'high' && data[j].high > data[i].high) isPivot = false;
                if (type === 'low' && data[j].low < data[i].low) isPivot = false;
            }
            if (isPivot) {
                pivots.push({ index: i, time: data[i].time, price: type === 'high' ? data[i].high : data[i].low });
            }
        }
        return pivots;
    };

    const highs = findPivots('high').reverse();
    const lows = findPivots('low').reverse();

    // Draw downtrend line connecting last highest high and a subsequent high
    if (highs.length >= 2) {
        let p1 = highs[0];
        for (let i = 1; i < highs.length; i++) {
            // Find a slightly higher high to form a downtrend from left to right
            // Or just connect the top 2 recent ones that form a valid declining line
            if (highs[i].price > p1.price) {
                trendlines.push({
                    time1: highs[i].time,
                    price1: Math.round(highs[i].price * 100) / 100,
                    time2: p1.time,
                    price2: Math.round(p1.price * 100) / 100,
                    type: 'downtrend',
                });
                break; // Just one line for now
            }
        }
    }

    // Draw uptrend line using lows
    if (lows.length >= 2) {
        let p1 = lows[0];
        for (let i = 1; i < lows.length; i++) {
            if (lows[i].price < p1.price) {
                trendlines.push({
                    time1: lows[i].time,
                    price1: Math.round(lows[i].price * 100) / 100,
                    time2: p1.time,
                    price2: Math.round(p1.price * 100) / 100,
                    type: 'uptrend',
                });
                break;
            }
        }
    }

    return trendlines;
}
