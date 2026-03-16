import { OHLCV } from '../utils/types';
import { generateMockData } from '../utils/mock-data';

/**
 * Fetch historical data for a symbol + timeframe.
 * Tries Binance for crypto pairs, Yahoo Finance proxy for stocks.
 * Falls back to deterministic mock data.
 */
export async function fetchData(symbol: string, interval: string = '1d', mock: boolean = false): Promise<OHLCV[]> {
  if (mock) {
    return generateMockData(symbol, 250);
  }

  try {
    if (symbol.endsWith('USDT') || symbol.endsWith('BUSD') || symbol.endsWith('BTC') || symbol.endsWith('ETH')) {
      return await fetchBinanceData(symbol, interval);
    } else {
      return await fetchYahooFinanceData(symbol, interval);
    }
  } catch (error) {
    console.warn(`Failed to fetch real data for ${symbol}, falling back to mock.`, error);
    return generateMockData(symbol, 250);
  }
}

/**
 * Map our unified timeframe keys to Binance kline interval values.
 */
function toBinanceInterval(interval: string): string {
  const map: Record<string, string> = {
    '1m': '1m', '3m': '3m', '5m': '5m', '15m': '15m', '30m': '30m',
    '1h': '1h', '2h': '2h', '4h': '4h', '6h': '6h', '8h': '8h', '12h': '12h',
    '1d': '1d', '3d': '3d', '1w': '1w', '1M': '1M',
  };
  return map[interval] || '1d';
}

async function fetchBinanceData(symbol: string, interval: string = '1d', limit: number = 500): Promise<OHLCV[]> {
  const binanceInterval = toBinanceInterval(interval);
  const url = `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${binanceInterval}&limit=${limit}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error('Binance API failed');

  const json = await response.json();

  return json.map((d: any) => ({
    time: Math.floor(d[0] / 1000),
    open: parseFloat(d[1]),
    high: parseFloat(d[2]),
    low: parseFloat(d[3]),
    close: parseFloat(d[4]),
    volume: parseFloat(d[5]),
  }));
}

/**
 * Map our timeframe keys to Yahoo Finance interval + range parameters.
 */
function toYahooParams(interval: string): { interval: string; range: string } {
  const map: Record<string, { interval: string; range: string }> = {
    '1m': { interval: '1m', range: '1d' },
    '5m': { interval: '5m', range: '5d' },
    '15m': { interval: '15m', range: '5d' },
    '30m': { interval: '30m', range: '1mo' },
    '1h': { interval: '60m', range: '1mo' },
    '4h': { interval: '60m', range: '6mo' }, // Yahoo doesn't have 4h natively
    '1d': { interval: '1d', range: '1y' },
    '1w': { interval: '1wk', range: '5y' },
    '1M': { interval: '1mo', range: '10y' },
  };
  return map[interval] || { interval: '1d', range: '1y' };
}

async function fetchYahooFinanceData(symbol: string, interval: string = '1d'): Promise<OHLCV[]> {
  const params = toYahooParams(interval);
  const response = await fetch(`/api/yahoo?symbol=${symbol}&interval=${params.interval}&range=${params.range}`);
  if (!response.ok) throw new Error('Yahoo proxy failed');
  const data: OHLCV[] = await response.json();
  return data;
}
