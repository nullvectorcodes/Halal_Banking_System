import { OHLCV } from './types';
import { RSI, MACD, Stochastic } from 'technicalindicators';

export function calculateRSI(data: OHLCV[], period = 14) {
  const closes = data.map((d) => d.close);
  const rsiValues = RSI.calculate({ values: closes, period });

  const rsiData = [];
  const padding = data.length - rsiValues.length;
  for (let i = 0; i < data.length; i++) {
    if (i >= padding) {
      rsiData.push({
        time: data[i].time,
        value: rsiValues[i - padding],
      });
    }
  }

  return rsiData;
}

export function calculateMACD(data: OHLCV[]) {
  const closes = data.map((d) => d.close);
  const macdValues = MACD.calculate({
    values: closes,
    fastPeriod: 12,
    slowPeriod: 26,
    signalPeriod: 9,
    SimpleMAOscillator: false,
    SimpleMASignal: false,
  });

  const formattedData = [];
  const padding = data.length - macdValues.length;
  for (let i = 0; i < data.length; i++) {
    if (i >= padding) {
      const macd = macdValues[i - padding];
      formattedData.push({
        time: data[i].time,
        macd: macd.MACD,
        signal: macd.signal,
        histogram: macd.histogram,
      });
    }
  }

  return formattedData;
}

/**
 * Stochastic RSI — a momentum oscillator that measures the level of RSI
 * relative to its high-low range over a set time period.
 * Ranges from 0 to 100.
 * Overbought > 80, Oversold < 20.
 *
 * StochRSI = (RSI - RSI_Low) / (RSI_High - RSI_Low)
 * %K = SMA of StochRSI (fast line)
 * %D = SMA of %K (slow signal line)
 */
export function calculateStochRSI(data: OHLCV[], rsiPeriod = 14, stochPeriod = 14, kSmooth = 3, dSmooth = 3) {
  const closes = data.map(d => d.close);
  const rsiValues = RSI.calculate({ values: closes, period: rsiPeriod });

  if (rsiValues.length < stochPeriod) return { k: [], d: [] };

  // Calculate Stochastic of RSI values
  const stochRSI: number[] = [];
  for (let i = stochPeriod - 1; i < rsiValues.length; i++) {
    const window = rsiValues.slice(i - stochPeriod + 1, i + 1);
    const rsiHigh = Math.max(...window);
    const rsiLow = Math.min(...window);
    const range = rsiHigh - rsiLow;
    stochRSI.push(range === 0 ? 50 : ((rsiValues[i] - rsiLow) / range) * 100);
  }

  // Smooth %K with SMA
  const kValues: number[] = [];
  for (let i = kSmooth - 1; i < stochRSI.length; i++) {
    const sum = stochRSI.slice(i - kSmooth + 1, i + 1).reduce((a, b) => a + b, 0);
    kValues.push(sum / kSmooth);
  }

  // %D = SMA of %K
  const dValues: number[] = [];
  for (let i = dSmooth - 1; i < kValues.length; i++) {
    const sum = kValues.slice(i - dSmooth + 1, i + 1).reduce((a, b) => a + b, 0);
    dValues.push(sum / dSmooth);
  }

  // Align to timestamps
  const rsiPad = data.length - rsiValues.length;
  const stochPad = stochPeriod - 1;
  const kPad = kSmooth - 1;
  const dPad = dSmooth - 1;
  const totalKPad = rsiPad + stochPad + kPad;
  const totalDPad = totalKPad + dPad;

  const kData = kValues.map((val, i) => ({
    time: data[totalKPad + i].time,
    value: val,
  }));

  const dData = dValues.map((val, i) => ({
    time: data[totalDPad + i].time,
    value: val,
  }));

  return { k: kData, d: dData };
}

/**
 * ATR (Average True Range) — measures market volatility.
 * Higher ATR = more volatile. Traders use it for:
 *   - Position sizing (risk per trade)
 *   - Setting stop losses (1.5x-2x ATR below entry)
 *   - Trailing stops
 *   - Determining breakout validity (breakout should exceed ATR)
 */
export function calculateATR(data: OHLCV[], period = 14) {
  const atrData: { time: number | string; value: number }[] = [];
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

    if (i === period - 1) {
      const avg = trValues.reduce((a, b) => a + b, 0) / period;
      atrData.push({ time: data[i].time, value: avg });
    } else if (i > period - 1) {
      const prevATR = atrData[atrData.length - 1].value;
      atrData.push({ time: data[i].time, value: (prevATR * (period - 1) + tr) / period });
    }
  }

  return atrData;
}
