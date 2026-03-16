import { OHLCV } from './types';

// Seeded random generator for determinism
function mulberry32(a: number) {
    return function () {
        let t = (a += 0x6d2b79f5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function generateMockData(
    symbol: string,
    days: number = 200,
    startPrice: number = 100
): OHLCV[] {
    // Use sum of char codes as seed for consistent data per symbol
    const seed = symbol.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0) + 12345;
    const random = mulberry32(seed);

    const data: OHLCV[] = [];
    const now = new Date();

    // Start X days in the past
    let currentDate = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    let currentPrice = startPrice;

    // Volatility parameters
    const volatility = 0.02; // 2% 
    const trend = 0.0005; // Slightly bullish bias

    for (let i = 0; i < days; i++) {
        // Skip weekends to resemble real market daily data
        const dayOfWeek = currentDate.getDay();
        if (dayOfWeek === 0 || dayOfWeek === 6) {
            currentDate.setDate(currentDate.getDate() + 1);
            continue;
        }

        // Generate OHLC components using random walk with momentum variation
        const change = currentPrice * (random() * volatility * 2 - volatility + trend);
        const open = currentPrice;
        const close = Math.max(0.01, open + change);

        // Create high/low with some noise
        const highNoise = currentPrice * (random() * volatility);
        const lowNoise = currentPrice * (random() * volatility);

        const high = Math.max(open, close) + highNoise;
        const low = Math.min(open, close) - lowNoise;

        const volume = Math.floor(random() * 1000000) + 50000;

        data.push({
            time: Math.floor(currentDate.getTime() / 1000), // lightweight charts likes SECONDS
            open,
            high,
            low,
            close,
            volume,
        });

        currentPrice = close;
        currentDate.setDate(currentDate.getDate() + 1);
    }

    return data;
}
