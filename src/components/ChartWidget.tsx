'use client';

import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  createChart, IChartApi, ISeriesApi, SeriesMarker,
  IPriceLine, ColorType, Time,
} from 'lightweight-charts';
import { OHLCV } from '@/utils/types';
import { fetchData } from '@/services/data-service';
import { detectFVG } from '@/utils/fvg';
import { calculateSupportResistance } from '@/utils/support-resistance';
import { detectSupplyDemand } from '@/utils/supply-demand';
import { calculateTrendlines } from '@/utils/trendlines';
import { calculateRSI, calculateMACD, calculateStochRSI, calculateATR } from '@/utils/indicators';
import { detectOrderBlocks } from '@/utils/order-blocks';
import { calculateEMA, calculateVWAP, calculateBollingerBands } from '@/utils/overlays';
import { convertToHeikinAshi } from '@/utils/heikin-ashi';
import { detectLiquiditySweeps } from '@/utils/liquidity-sweeps';
import { calculateFibonacci } from '@/utils/fibonacci';
import { detectCHoCHBOS } from '@/utils/choch-bos';
import { DrawingTool, Drawing, DrawingPoint } from '@/utils/drawing-types';
import { ChartType } from '@/app/page';

interface ChartWidgetProps {
  symbol: string;
  activeOverlays: Record<string, boolean>;
  timeframe: string;
  chartType: ChartType;
  drawingTool: DrawingTool;
}

const EMA_COLORS = ['#F59E0B', '#3B82F6', '#A78BFA'];

const FIB_COLORS: Record<number, string> = {
  0: '#52525B', 0.236: '#6366F1', 0.382: '#818CF8', 0.5: '#A78BFA',
  0.618: '#F59E0B', 0.786: '#FB923C', 1: '#52525B',
  1.272: '#10B981', 1.618: '#34D399', 2.618: '#6EE7B7',
};

const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1.0];

// Timeframe to milliseconds
const TF_MS: Record<string, number> = {
  '1m': 60_000, '5m': 300_000, '15m': 900_000,
  '1h': 3_600_000, '4h': 14_400_000,
  '1d': 86_400_000, '1w': 604_800_000,
};

// Timeframe to Binance kline WS interval
const TF_WS: Record<string, string> = {
  '1m': '1m', '5m': '5m', '15m': '15m',
  '1h': '1h', '4h': '4h', '1d': '1d', '1w': '1w',
};

function computeOscillatorLayout(activeOverlays: Record<string, boolean>) {
  const oscIds = ['rsi', 'macd', 'stochrsi', 'atr'];
  const activeOscs = oscIds.filter(id => activeOverlays[id]);
  const count = activeOscs.length;

  if (count === 0) {
    return { mainBottom: 0.15, panels: {} as Record<string, { top: number; bottom: number }> };
  }

  const totalBottom = Math.min(0.12 + count * 0.08, 0.45);
  const panelHeight = totalBottom / count;
  const gap = 0.005;

  const panels: Record<string, { top: number; bottom: number }> = {};
  activeOscs.forEach((id, idx) => {
    panels[id] = {
      top: 1 - totalBottom + idx * panelHeight + gap,
      bottom: (count - 1 - idx) * panelHeight + gap,
    };
  });

  return { mainBottom: totalBottom, panels };
}

function isNearDrawing(
  drawing: Drawing, px: number, py: number,
  toPixel: (pt: DrawingPoint) => { x: number; y: number },
  threshold = 12,
): boolean {
  if (drawing.tool === 'pen') {
    for (let i = 1; i < drawing.points.length; i++) {
      const a = toPixel(drawing.points[i - 1]);
      const b = toPixel(drawing.points[i]);
      if (distToSegment(px, py, a.x, a.y, b.x, b.y) < threshold) return true;
    }
  } else if (drawing.tool === 'line') {
    if (drawing.points.length < 2) return false;
    const a = toPixel(drawing.points[0]);
    const b = toPixel(drawing.points[1]);
    return distToSegment(px, py, a.x, a.y, b.x, b.y) < threshold;
  } else if (drawing.tool === 'hline') {
    if (drawing.points.length < 1) return false;
    const pt = toPixel(drawing.points[0]);
    return Math.abs(py - pt.y) < threshold;
  } else if (drawing.tool === 'rect' || drawing.tool === 'fib-manual') {
    if (drawing.points.length < 2) return false;
    const p1 = toPixel(drawing.points[0]);
    const p2 = toPixel(drawing.points[1]);
    return px >= Math.min(p1.x, p2.x) - threshold && px <= Math.max(p1.x, p2.x) + threshold
        && py >= Math.min(p1.y, p2.y) - threshold && py <= Math.max(p1.y, p2.y) + threshold;
  }
  return false;
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1, dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function formatCountdown(ms: number): string {
  if (ms <= 0) return '00:00';
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function ChartWidget({
  symbol, activeOverlays, timeframe, chartType, drawingTool,
}: ChartWidgetProps) {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rawData, setRawData] = useState<OHLCV[]>([]);
  const [data, setData] = useState<OHLCV[]>([]);

  // Live state
  const [liveCandle, setLiveCandle] = useState<OHLCV | null>(null);
  const [countdown, setCountdown] = useState('');
  const [candleCloseTime, setCandleCloseTime] = useState<number>(0);
  const [lastTimestamp, setLastTimestamp] = useState('');

  // Overlay cleanup refs
  const srLinesRef = useRef<IPriceLine[]>([]);
  const sdLinesRef = useRef<IPriceLine[]>([]);
  const obLinesRef = useRef<IPriceLine[]>([]);
  const fibLinesRef = useRef<IPriceLine[]>([]);
  const trendSeriesRef = useRef<ISeriesApi<'Line'>[]>([]);
  const emaSeriesRef = useRef<ISeriesApi<'Line'>[]>([]);
  const vwapSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bbSeriesRef = useRef<ISeriesApi<'Line'>[]>([]);
  const rsiSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const stochRsiSeriesRef = useRef<{ k: ISeriesApi<'Line'>; d: ISeriesApi<'Line'> } | null>(null);
  const atrSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const macdSeriesRef = useRef<{
    histogram: ISeriesApi<'Histogram'>; macdLine: ISeriesApi<'Line'>; signalLine: ISeriesApi<'Line'>;
  } | null>(null);
  const chochSeriesRef = useRef<ISeriesApi<'Line'>[]>([]);

  // Drawing state
  const drawingsRef = useRef<Drawing[]>([]);
  const activeDrawingRef = useRef<Drawing | null>(null);
  const isDrawingRef = useRef(false);
  const drawingToolRef = useRef<DrawingTool>(drawingTool);
  drawingToolRef.current = drawingTool;
  const draggingRef = useRef<{ drawingId: string; startPx: DrawingPoint; offsetPoints: DrawingPoint[] } | null>(null);

  const [priceInfo, setPriceInfo] = useState<{
    price: number; change: number; changePercent: number;
    high: number; low: number; volume: number;
  } | null>(null);

  const oscLayout = useMemo(() => computeOscillatorLayout(activeOverlays), [activeOverlays]);

  useEffect(() => {
    if (rawData.length === 0) return;
    setData(chartType === 'heikin-ashi' ? convertToHeikinAshi(rawData) : rawData);
  }, [rawData, chartType]);

  useEffect(() => {
    if (rawData.length < 2) return;
    const latest = rawData[rawData.length - 1];
    const prev = rawData[rawData.length - 2];
    const change = latest.close - prev.close;
    const recentSlice = rawData.slice(-24);
    setPriceInfo({
      price: latest.close, change,
      changePercent: (change / prev.close) * 100,
      high: Math.max(...recentSlice.map(d => d.high)),
      low: Math.min(...recentSlice.map(d => d.low)),
      volume: latest.volume,
    });
  }, [rawData]);

  // Fetch historical data
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchData(symbol, timeframe).then(ohlcv => {
      if (active) { setRawData(ohlcv); setLoading(false); }
    }).catch(err => {
      if (active) { setError(err.message); setLoading(false); }
    });
    return () => { active = false; };
  }, [symbol, timeframe]);

  // ═══ Live WebSocket candle streaming ═══
  useEffect(() => {
    const isCrypto = symbol.endsWith('USDT') || symbol.endsWith('BUSD') || symbol.endsWith('BTC') || symbol.endsWith('ETH');
    if (!isCrypto) return;

    const wsSymbol = symbol.toLowerCase();
    const wsInterval = TF_WS[timeframe] || '1d';
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout>;

    function connect() {
      ws = new WebSocket(`wss://stream.binance.com:9443/ws/${wsSymbol}@kline_${wsInterval}`);

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          const k = msg.k;
          if (!k) return;

          const candle: OHLCV = {
            time: Math.floor(k.t / 1000),
            open: parseFloat(k.o),
            high: parseFloat(k.h),
            low: parseFloat(k.l),
            close: parseFloat(k.c),
            volume: parseFloat(k.v),
          };

          setLiveCandle(candle);
          setCandleCloseTime(k.T); // close time in ms

          // Update timestamp
          const now = new Date();
          setLastTimestamp(now.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }));

          // Update the chart in real-time
          if (candleSeriesRef.current) {
            candleSeriesRef.current.update({
              time: candle.time as Time,
              open: candle.open,
              high: candle.high,
              low: candle.low,
              close: candle.close,
            });
          }
          if (volumeSeriesRef.current) {
            volumeSeriesRef.current.update({
              time: candle.time as Time,
              value: candle.volume,
              color: candle.close >= candle.open ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)',
            });
          }

          // Update priceInfo with live data
          setPriceInfo(prev => {
            if (!prev) return prev;
            const change = candle.close - (prev.price - prev.change);
            return {
              price: candle.close,
              change,
              changePercent: prev.price > 0 ? (change / (candle.close - change)) * 100 : 0,
              high: Math.max(prev.high, candle.high),
              low: Math.min(prev.low, candle.low),
              volume: candle.volume,
            };
          });

          // If candle is closed, add to rawData
          if (k.x) {
            setRawData(prev => {
              const lastTime = prev.length > 0 ? prev[prev.length - 1].time : 0;
              if (candle.time === lastTime) {
                return [...prev.slice(0, -1), candle];
              }
              return [...prev, candle];
            });
          }
        } catch {}
      };

      ws.onclose = () => { reconnectTimer = setTimeout(connect, 3000); };
      ws.onerror = () => { ws?.close(); };
    }

    connect();

    return () => {
      ws?.close();
      clearTimeout(reconnectTimer);
      setLiveCandle(null);
    };
  }, [symbol, timeframe]);

  // ═══ Countdown timer ═══
  useEffect(() => {
    if (!candleCloseTime) return;
    const timer = setInterval(() => {
      const remaining = candleCloseTime - Date.now();
      setCountdown(formatCountdown(remaining));
    }, 1000);
    return () => clearInterval(timer);
  }, [candleCloseTime]);

  // Initialize chart
  useEffect(() => {
    if (!chartContainerRef.current || data.length === 0) return;

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: '#52525B',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#111113' },
        horzLines: { color: '#111113' },
      },
      crosshair: {
        mode: 0,
        vertLine: { width: 1, color: '#27272A', style: 3, labelBackgroundColor: '#18181B' },
        horzLine: { width: 1, color: '#27272A', style: 3, labelBackgroundColor: '#18181B' },
      },
      timeScale: {
        borderColor: '#111113',
        timeVisible: true,
        secondsVisible: false,
      },
      rightPriceScale: {
        borderColor: '#111113',
        autoScale: true,
        scaleMargins: { top: 0.05, bottom: oscLayout.mainBottom },
      },
      autoSize: true,
    });
    chartRef.current = chart;

    const candleSeries = chart.addCandlestickSeries({
      upColor: '#10B981', downColor: '#EF4444',
      borderVisible: false,
      wickUpColor: '#10B98199', wickDownColor: '#EF444499',
    });
    candleSeries.setData(data.map(d => ({ ...d, time: d.time as Time })));
    candleSeriesRef.current = candleSeries;

    const volumeSeries = chart.addHistogramSeries({
      color: '#27272A', priceFormat: { type: 'volume' }, priceScaleId: 'vol',
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.85, bottom: 0 },
    });
    volumeSeries.setData(data.map(d => ({
      time: d.time as Time, value: d.volume,
      color: d.close >= d.open ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)',
    })));
    volumeSeriesRef.current = volumeSeries;

    chart.timeScale().fitContent();

    const handleVisibleRangeChange = () => renderDrawings();
    chart.timeScale().subscribeVisibleLogicalRangeChange(handleVisibleRangeChange);

    return () => {
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleVisibleRangeChange);
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      srLinesRef.current = [];
      sdLinesRef.current = [];
      obLinesRef.current = [];
      fibLinesRef.current = [];
      trendSeriesRef.current = [];
      emaSeriesRef.current = [];
      vwapSeriesRef.current = null;
      bbSeriesRef.current = [];
      rsiSeriesRef.current = null;
      stochRsiSeriesRef.current = null;
      atrSeriesRef.current = null;
      macdSeriesRef.current = null;
      chochSeriesRef.current = [];
    };
  }, [data, oscLayout.mainBottom]);

  const removePriceLines = (lines: IPriceLine[], series: ISeriesApi<'Candlestick'>) => {
    lines.forEach(l => { try { series.removePriceLine(l); } catch {} });
  };
  const removeSeriesList = (list: ISeriesApi<any>[], chart: IChartApi) => {
    list.forEach(s => { try { chart.removeSeries(s); } catch {} });
  };

  // Overlay toggles
  useEffect(() => {
    if (!chartRef.current || !candleSeriesRef.current || data.length === 0) return;
    const chart = chartRef.current;
    const series = candleSeriesRef.current;
    const analysisData = rawData.length > 0 ? rawData : data;

    chart.priceScale('right').applyOptions({
      scaleMargins: { top: 0.05, bottom: oscLayout.mainBottom },
    });

    // === MARKERS ===
    let allMarkers: SeriesMarker<Time>[] = [];

    if (activeOverlays?.fvg) {
      const fvgs = detectFVG(analysisData);
      allMarkers.push(...fvgs.filter(f => !f.mitigated).map(f => ({
        time: f.time as Time,
        position: (f.type === 'bullish' ? 'belowBar' : 'aboveBar') as 'belowBar' | 'aboveBar',
        color: f.type === 'bullish' ? '#34D39980' : '#FB718580',
        shape: (f.type === 'bullish' ? 'arrowUp' : 'arrowDown') as 'arrowUp' | 'arrowDown',
        text: 'FVG', size: 1,
      })));
    }

    if (activeOverlays?.liq) {
      const sweeps = detectLiquiditySweeps(analysisData);
      allMarkers.push(...sweeps.map(s => ({
        time: s.time as Time,
        position: (s.type === 'buy-side' ? 'aboveBar' : 'belowBar') as 'aboveBar' | 'belowBar',
        color: s.type === 'buy-side' ? '#F472B6' : '#22D3EE',
        shape: (s.type === 'buy-side' ? 'arrowDown' : 'arrowUp') as 'arrowDown' | 'arrowUp',
        text: 'Sweep', size: 1,
      })));
    }

    allMarkers.sort((a, b) => {
      const ta = typeof a.time === 'number' ? a.time : 0;
      const tb = typeof b.time === 'number' ? b.time : 0;
      return ta - tb;
    });
    series.setMarkers(allMarkers);

    // === SUPPORT & RESISTANCE ===
    removePriceLines(srLinesRef.current, series);
    srLinesRef.current = [];
    if (activeOverlays?.sr) {
      const levels = calculateSupportResistance(analysisData);
      levels.slice(0, 6).forEach(l => {
        const isSupport = l.type === 'support';
        srLinesRef.current.push(series.createPriceLine({
          price: l.price,
          color: isSupport ? '#3B82F6' : '#F97316',
          lineWidth: 2, lineStyle: 0,
          axisLabelVisible: true,
          title: isSupport ? `S (${l.touches})` : `R (${l.touches})`,
        }));
      });
    }

    // === SUPPLY & DEMAND ===
    removePriceLines(sdLinesRef.current, series);
    sdLinesRef.current = [];
    if (activeOverlays?.sd) {
      const zones = detectSupplyDemand(analysisData).slice(-4);
      zones.forEach(z => {
        const isSupply = z.type === 'supply';
        const color = isSupply ? '#E879F9' : '#22D3EE';
        sdLinesRef.current.push(series.createPriceLine({
          price: z.top, color: color + '70', lineWidth: 1, lineStyle: 3,
          axisLabelVisible: false,
          title: isSupply ? 'Supply' : '',
        }));
        sdLinesRef.current.push(series.createPriceLine({
          price: z.bottom, color: color + '70', lineWidth: 1, lineStyle: 3,
          axisLabelVisible: false,
          title: isSupply ? '' : 'Demand',
        }));
      });
    }

    // === ORDER BLOCKS ===
    removePriceLines(obLinesRef.current, series);
    obLinesRef.current = [];
    if (activeOverlays?.ob) {
      const blocks = detectOrderBlocks(analysisData).slice(-4);
      blocks.forEach(ob => {
        const color = ob.type === 'bullish' ? '#22D3EE40' : '#F472B640';
        obLinesRef.current.push(series.createPriceLine({
          price: ob.top, color, lineWidth: 1, lineStyle: 3,
          axisLabelVisible: false, title: ob.type === 'bullish' ? 'BullOB' : '',
        }));
        obLinesRef.current.push(series.createPriceLine({
          price: ob.bottom, color, lineWidth: 1, lineStyle: 3,
          axisLabelVisible: false, title: ob.type === 'bearish' ? 'BearOB' : '',
        }));
      });
    }

    // === FIBONACCI ===
    removePriceLines(fibLinesRef.current, series);
    fibLinesRef.current = [];
    if (activeOverlays?.fib) {
      const fib = calculateFibonacci(analysisData);
      if (fib) {
        const keyLevels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1.0];
        fib.levels.filter(l => keyLevels.includes(l.level)).forEach(level => {
          const color = FIB_COLORS[level.level] || '#71717A';
          const isGolden = level.level === 0.618 || level.level === 0.5;
          fibLinesRef.current.push(series.createPriceLine({
            price: level.price, color,
            lineWidth: isGolden ? 2 : 1,
            lineStyle: level.level === 0 || level.level === 1 ? 0 : 2,
            axisLabelVisible: isGolden, title: level.label,
          }));
        });
      }
    }

    // === TRENDLINES ===
    removeSeriesList(trendSeriesRef.current, chart);
    trendSeriesRef.current = [];
    if (activeOverlays?.trend) {
      calculateTrendlines(analysisData).forEach(line => {
        const ts = chart.addLineSeries({
          color: line.type === 'uptrend' ? '#10B98180' : '#EF444480',
          lineWidth: 2, lineStyle: 0, crosshairMarkerVisible: false,
          lastValueVisible: false, priceLineVisible: false,
        });
        ts.setData([
          { time: line.time1 as Time, value: line.price1 },
          { time: line.time2 as Time, value: line.price2 },
        ]);
        trendSeriesRef.current.push(ts);
      });
    }

    // === EMA ===
    removeSeriesList(emaSeriesRef.current, chart);
    emaSeriesRef.current = [];
    if (activeOverlays?.ema) {
      calculateEMA(analysisData, [20, 50, 200]).forEach((result, idx) => {
        if (result.data.length === 0) return;
        const es = chart.addLineSeries({
          color: EMA_COLORS[idx] + '99', lineWidth: 1,
          crosshairMarkerVisible: false,
          lastValueVisible: false, priceLineVisible: false,
          title: `EMA${result.period}`,
        });
        es.setData(result.data.map(d => ({ time: d.time as Time, value: d.value })));
        emaSeriesRef.current.push(es);
      });
    }

    // === VWAP ===
    if (vwapSeriesRef.current) { try { chart.removeSeries(vwapSeriesRef.current); } catch {} vwapSeriesRef.current = null; }
    if (activeOverlays?.vwap) {
      const vwapData = calculateVWAP(analysisData);
      if (vwapData.length > 0) {
        const vs = chart.addLineSeries({
          color: '#E879F9AA', lineWidth: 2, lineStyle: 0,
          crosshairMarkerVisible: false, lastValueVisible: true, priceLineVisible: false, title: 'VWAP',
        });
        vs.setData(vwapData.map(d => ({ time: d.time as Time, value: d.value })));
        vwapSeriesRef.current = vs;
      }
    }

    // === BOLLINGER BANDS ===
    removeSeriesList(bbSeriesRef.current, chart);
    bbSeriesRef.current = [];
    if (activeOverlays?.bb) {
      const bb = calculateBollingerBands(analysisData);
      const bbOpts = { lineWidth: 1 as const, crosshairMarkerVisible: false, lastValueVisible: false, priceLineVisible: false };
      const bbU = chart.addLineSeries({ ...bbOpts, color: 'rgba(96,165,250,0.35)' });
      bbU.setData(bb.upper.map(d => ({ time: d.time as Time, value: d.value })));
      const bbM = chart.addLineSeries({ ...bbOpts, color: 'rgba(96,165,250,0.2)', lineStyle: 2, title: 'BB' });
      bbM.setData(bb.middle.map(d => ({ time: d.time as Time, value: d.value })));
      const bbL = chart.addLineSeries({ ...bbOpts, color: 'rgba(96,165,250,0.35)' });
      bbL.setData(bb.lower.map(d => ({ time: d.time as Time, value: d.value })));
      bbSeriesRef.current.push(bbU, bbM, bbL);
    }

    // === CHoCH / BOS ===
    removeSeriesList(chochSeriesRef.current, chart);
    chochSeriesRef.current = [];
    if (activeOverlays?.choch) {
      const breaks = detectCHoCHBOS(analysisData);
      breaks.forEach(b => {
        const isChoch = b.type === 'choch';
        const isBullish = b.direction === 'bullish';
        const color = isChoch ? (isBullish ? '#22D3EE' : '#F472B6') : (isBullish ? '#10B981' : '#EF4444');
        const ls = chart.addLineSeries({
          color, lineWidth: isChoch ? 2 : 1, lineStyle: isChoch ? 0 : 2,
          crosshairMarkerVisible: false, lastValueVisible: false, priceLineVisible: false,
          title: isChoch ? `CHoCH ${isBullish ? '↑' : '↓'}` : `BOS ${isBullish ? '↑' : '↓'}`,
        });
        ls.setData([
          { time: b.swingTime as Time, value: b.price },
          { time: b.time as Time, value: b.price },
        ]);
        chochSeriesRef.current.push(ls);
      });
    }

    // === OSCILLATORS ===
    if (activeOverlays?.rsi && !rsiSeriesRef.current && oscLayout.panels['rsi']) {
      const p = oscLayout.panels['rsi'];
      const rs = chart.addLineSeries({ color: '#818CF8', lineWidth: 1, priceScaleId: 'rsi', title: 'RSI', lastValueVisible: true, priceLineVisible: false });
      rs.priceScale().applyOptions({ scaleMargins: { top: p.top, bottom: p.bottom } });
      rs.setData(calculateRSI(analysisData) as any);
      rs.createPriceLine({ price: 70, color: '#3F3F4640', lineWidth: 1, lineStyle: 2 });
      rs.createPriceLine({ price: 30, color: '#3F3F4640', lineWidth: 1, lineStyle: 2 });
      rsiSeriesRef.current = rs;
    } else if (!activeOverlays?.rsi && rsiSeriesRef.current) {
      try { chart.removeSeries(rsiSeriesRef.current); } catch {} rsiSeriesRef.current = null;
    }

    if (activeOverlays?.stochrsi && !stochRsiSeriesRef.current && oscLayout.panels['stochrsi']) {
      const p = oscLayout.panels['stochrsi'];
      const stochData = calculateStochRSI(analysisData);
      if (stochData.k.length > 0) {
        const kL = chart.addLineSeries({ color: '#3B82F6', lineWidth: 1, priceScaleId: 'stochrsi', title: 'StochK', lastValueVisible: true, priceLineVisible: false });
        kL.priceScale().applyOptions({ scaleMargins: { top: p.top, bottom: p.bottom } });
        kL.setData(stochData.k.map(d => ({ time: d.time as Time, value: d.value })));
        kL.createPriceLine({ price: 80, color: '#3F3F4640', lineWidth: 1, lineStyle: 2 });
        kL.createPriceLine({ price: 20, color: '#3F3F4640', lineWidth: 1, lineStyle: 2 });
        const dL = chart.addLineSeries({ color: '#F59E0B', lineWidth: 1, priceScaleId: 'stochrsi', lastValueVisible: false, priceLineVisible: false });
        dL.setData(stochData.d.map(d => ({ time: d.time as Time, value: d.value })));
        stochRsiSeriesRef.current = { k: kL, d: dL };
      }
    } else if (!activeOverlays?.stochrsi && stochRsiSeriesRef.current) {
      try { chart.removeSeries(stochRsiSeriesRef.current.k); chart.removeSeries(stochRsiSeriesRef.current.d); } catch {}
      stochRsiSeriesRef.current = null;
    }

    if (activeOverlays?.atr && !atrSeriesRef.current && oscLayout.panels['atr']) {
      const p = oscLayout.panels['atr'];
      const atrData = calculateATR(analysisData);
      if (atrData.length > 0) {
        const as2 = chart.addLineSeries({ color: '#F97316', lineWidth: 1, priceScaleId: 'atr', title: 'ATR', lastValueVisible: true, priceLineVisible: false });
        as2.priceScale().applyOptions({ scaleMargins: { top: p.top, bottom: p.bottom } });
        as2.setData(atrData.map(d => ({ time: d.time as Time, value: d.value })));
        atrSeriesRef.current = as2;
      }
    } else if (!activeOverlays?.atr && atrSeriesRef.current) {
      try { chart.removeSeries(atrSeriesRef.current); } catch {} atrSeriesRef.current = null;
    }

    if (activeOverlays?.macd && !macdSeriesRef.current && oscLayout.panels['macd']) {
      const p = oscLayout.panels['macd'];
      const macdData = calculateMACD(analysisData);
      const hist = chart.addHistogramSeries({ priceScaleId: 'macd', lastValueVisible: false, priceLineVisible: false });
      hist.priceScale().applyOptions({ scaleMargins: { top: p.top, bottom: p.bottom } });
      hist.setData(macdData.map((d: any) => ({
        time: d.time as Time, value: d.histogram,
        color: d.histogram > 0 ? 'rgba(16,185,129,0.3)' : 'rgba(239,68,68,0.3)',
      })));
      const ml = chart.addLineSeries({ priceScaleId: 'macd', color: '#3B82F6', lineWidth: 1, title: 'MACD', lastValueVisible: true, priceLineVisible: false });
      ml.setData(macdData.map((d: any) => ({ time: d.time as Time, value: d.macd })));
      const sl = chart.addLineSeries({ priceScaleId: 'macd', color: '#F59E0B', lineWidth: 1, lastValueVisible: false, priceLineVisible: false });
      sl.setData(macdData.map((d: any) => ({ time: d.time as Time, value: d.signal })));
      macdSeriesRef.current = { histogram: hist, macdLine: ml, signalLine: sl };
    } else if (!activeOverlays?.macd && macdSeriesRef.current) {
      try { chart.removeSeries(macdSeriesRef.current.histogram); chart.removeSeries(macdSeriesRef.current.macdLine); chart.removeSeries(macdSeriesRef.current.signalLine); } catch {}
      macdSeriesRef.current = null;
    }

  }, [data, rawData, activeOverlays, oscLayout]);

  // ═══ Drawing Engine ═══

  const getChartCoords = useCallback((e: React.MouseEvent): DrawingPoint | null => {
    const chart = chartRef.current, series = candleSeriesRef.current, container = chartContainerRef.current;
    if (!chart || !series || !container) return null;
    const rect = container.getBoundingClientRect();
    const timeCoord = chart.timeScale().coordinateToTime(e.clientX - rect.left);
    const priceCoord = series.coordinateToPrice(e.clientY - rect.top);
    if (timeCoord === null || priceCoord === null) return null;
    return { time: typeof timeCoord === 'number' ? timeCoord : 0, price: priceCoord };
  }, []);

  const getPixelCoords = useCallback((e: React.MouseEvent) => {
    const container = chartContainerRef.current;
    if (!container) return null;
    const rect = container.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, []);

  const makeToPixel = useCallback(() => {
    const chart = chartRef.current, series = candleSeriesRef.current;
    if (!chart || !series) return null;
    return (pt: DrawingPoint) => ({
      x: chart.timeScale().timeToCoordinate(pt.time as Time) ?? -999,
      y: series.priceToCoordinate(pt.price) ?? -999,
    });
  }, []);

  const renderDrawings = useCallback(() => {
    const canvas = canvasRef.current, chart = chartRef.current, series = candleSeriesRef.current, container = chartContainerRef.current;
    if (!canvas || !chart || !series || !container) return;

    const rect = container.getBoundingClientRect();
    canvas.width = rect.width * window.devicePixelRatio;
    canvas.height = rect.height * window.devicePixelRatio;
    canvas.style.width = `${rect.width}px`;
    canvas.style.height = `${rect.height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const allDrawings = [...drawingsRef.current];
    if (activeDrawingRef.current) allDrawings.push(activeDrawingRef.current);

    const toPixel = (pt: DrawingPoint) => ({
      x: chart.timeScale().timeToCoordinate(pt.time as Time) ?? -999,
      y: series.priceToCoordinate(pt.price) ?? -999,
    });

    for (const drawing of allDrawings) {
      if (drawing.points.length === 0) continue;
      ctx.strokeStyle = drawing.color;
      ctx.lineWidth = drawing.lineWidth;
      ctx.fillStyle = drawing.color;
      ctx.setLineDash([]);

      if (drawing.tool === 'pen') {
        if (drawing.points.length < 2) continue;
        ctx.beginPath();
        const first = toPixel(drawing.points[0]);
        ctx.moveTo(first.x, first.y);
        for (let i = 1; i < drawing.points.length; i++) { const pt = toPixel(drawing.points[i]); ctx.lineTo(pt.x, pt.y); }
        ctx.stroke();
      } else if (drawing.tool === 'line') {
        if (drawing.points.length < 2) continue;
        const p1 = toPixel(drawing.points[0]), p2 = toPixel(drawing.points[1]);
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
        ctx.beginPath(); ctx.arc(p1.x, p1.y, 4, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(p2.x, p2.y, 4, 0, Math.PI * 2); ctx.fill();
      } else if (drawing.tool === 'hline') {
        if (drawing.points.length < 1) continue;
        const pt = toPixel(drawing.points[0]);
        ctx.beginPath(); ctx.setLineDash([5, 5]);
        ctx.moveTo(0, pt.y); ctx.lineTo(rect.width, pt.y); ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = '10px var(--font-jetbrains), monospace';
        const label = drawing.points[0].price.toFixed(2);
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = drawing.color + '30';
        ctx.fillRect(rect.width - tw - 14, pt.y - 10, tw + 10, 16);
        ctx.fillStyle = drawing.color;
        ctx.fillText(label, rect.width - tw - 9, pt.y + 1);
      } else if (drawing.tool === 'rect') {
        if (drawing.points.length < 2) continue;
        const p1 = toPixel(drawing.points[0]), p2 = toPixel(drawing.points[1]);
        const x = Math.min(p1.x, p2.x), y = Math.min(p1.y, p2.y);
        const w = Math.abs(p2.x - p1.x), h = Math.abs(p2.y - p1.y);
        ctx.globalAlpha = 0.06; ctx.fillRect(x, y, w, h);
        ctx.globalAlpha = 0.5; ctx.setLineDash([4, 4]); ctx.strokeRect(x, y, w, h);
        ctx.setLineDash([]); ctx.globalAlpha = 1;
        ctx.fillStyle = drawing.color;
        ctx.beginPath(); ctx.arc(p1.x, p1.y, 3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(p2.x, p2.y, 3, 0, Math.PI * 2); ctx.fill();
      } else if (drawing.tool === 'fib-manual') {
        if (drawing.points.length < 2) continue;
        const p1 = toPixel(drawing.points[0]), p2 = toPixel(drawing.points[1]);
        const price1 = drawing.points[0].price, price2 = drawing.points[1].price;
        const priceRange = price2 - price1;
        const leftX = Math.min(p1.x, p2.x) - 20;
        const rightX = Math.max(p1.x, p2.x, rect.width * 0.6);

        for (const level of FIB_LEVELS) {
          const levelPrice = price1 + priceRange * (1 - level);
          const levelY = toPixel({ time: drawing.points[0].time, price: levelPrice }).y;
          const color = FIB_COLORS[level] || '#71717A';
          const isGolden = level === 0.618 || level === 0.5;

          if (level > 0) {
            const prevLevel = FIB_LEVELS[FIB_LEVELS.indexOf(level) - 1];
            const prevPrice = price1 + priceRange * (1 - prevLevel);
            const prevY = toPixel({ time: drawing.points[0].time, price: prevPrice }).y;
            ctx.globalAlpha = 0.04; ctx.fillStyle = color;
            ctx.fillRect(leftX, Math.min(levelY, prevY), rightX - leftX, Math.abs(levelY - prevY));
          }

          ctx.globalAlpha = isGolden ? 0.8 : 0.5;
          ctx.strokeStyle = color; ctx.lineWidth = isGolden ? 2 : 1;
          ctx.setLineDash(level === 0 || level === 1 ? [] : [4, 3]);
          ctx.beginPath(); ctx.moveTo(leftX, levelY); ctx.lineTo(rightX, levelY); ctx.stroke();
          ctx.setLineDash([]);

          ctx.globalAlpha = 1;
          ctx.font = isGolden ? 'bold 11px var(--font-jetbrains), monospace' : '10px var(--font-jetbrains), monospace';
          ctx.fillStyle = color;
          ctx.fillText(`${(level * 100).toFixed(1)}%  (${levelPrice.toFixed(2)})`, leftX + 4, levelY - 4);
        }

        ctx.globalAlpha = 1; ctx.fillStyle = '#F59E0B';
        ctx.beginPath(); ctx.arc(p1.x, p1.y, 5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(p2.x, p2.y, 5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#F59E0B60'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
        ctx.setLineDash([]); ctx.lineWidth = drawing.lineWidth;
      }
    }
  }, []);

  useEffect(() => { renderDrawings(); }, [data, renderDrawings]);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    const tool = drawingToolRef.current;
    const coords = getChartCoords(e);
    const pixel = getPixelCoords(e);
    if (!coords || !pixel) return;

    if (tool === 'eraser') {
      const toPixel = makeToPixel();
      if (!toPixel) return;
      for (let i = drawingsRef.current.length - 1; i >= 0; i--) {
        if (isNearDrawing(drawingsRef.current[i], pixel.x, pixel.y, toPixel)) {
          drawingsRef.current.splice(i, 1); renderDrawings(); return;
        }
      }
      return;
    }

    if (tool === 'none') {
      const toPixel = makeToPixel();
      if (!toPixel) return;
      for (let i = drawingsRef.current.length - 1; i >= 0; i--) {
        const d = drawingsRef.current[i];
        if (isNearDrawing(d, pixel.x, pixel.y, toPixel, 15)) {
          draggingRef.current = { drawingId: d.id, startPx: coords, offsetPoints: d.points.map(p => ({ ...p })) };
          return;
        }
      }
      return;
    }

    isDrawingRef.current = true;
    const newDrawing: Drawing = {
      id: `d_${Date.now()}`, tool, points: [coords],
      color: tool === 'pen' ? '#F59E0B' : tool === 'hline' ? '#60A5FA' : tool === 'rect' ? '#A78BFA' : tool === 'fib-manual' ? '#F59E0B' : '#10B981',
      lineWidth: tool === 'pen' ? 2 : 1.5,
    };
    if (tool === 'hline') {
      drawingsRef.current.push(newDrawing); isDrawingRef.current = false; renderDrawings(); return;
    }
    activeDrawingRef.current = newDrawing; renderDrawings();
  }, [getChartCoords, getPixelCoords, makeToPixel, renderDrawings]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    const coords = getChartCoords(e);
    if (!coords) return;

    if (draggingRef.current) {
      const drag = draggingRef.current;
      const drawing = drawingsRef.current.find(d => d.id === drag.drawingId);
      if (!drawing) return;
      const dt = coords.time - drag.startPx.time, dp = coords.price - drag.startPx.price;
      for (let i = 0; i < drawing.points.length; i++) {
        drawing.points[i] = { time: drag.offsetPoints[i].time + dt, price: drag.offsetPoints[i].price + dp };
      }
      renderDrawings(); return;
    }

    if (!isDrawingRef.current || !activeDrawingRef.current) return;
    const drawing = activeDrawingRef.current;
    if (drawing.tool === 'pen') { drawing.points.push(coords); }
    else { if (drawing.points.length === 1) drawing.points.push(coords); else drawing.points[1] = coords; }
    renderDrawings();
  }, [getChartCoords, renderDrawings]);

  const handleMouseUp = useCallback(() => {
    if (draggingRef.current) { draggingRef.current = null; renderDrawings(); return; }
    if (!isDrawingRef.current || !activeDrawingRef.current) return;
    const drawing = activeDrawingRef.current;
    if (drawing.points.length >= 2) drawingsRef.current.push(drawing);
    activeDrawingRef.current = null; isDrawingRef.current = false; renderDrawings();
  }, [renderDrawings]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && drawingToolRef.current !== 'none') {
        if (drawingsRef.current.length > 0) { drawingsRef.current.pop(); renderDrawings(); }
      }
      if (e.key === 'Escape' && activeDrawingRef.current) {
        activeDrawingRef.current = null; isDrawingRef.current = false; renderDrawings();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [renderDrawings]);

  const fmt = (n: number) => {
    if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(2) + 'K';
    return n.toFixed(2);
  };
  const fmtP = (n: number) => {
    if (n >= 10000) return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (n >= 1) return n.toFixed(2);
    return n.toFixed(6);
  };

  const activeOscCount = ['rsi', 'macd', 'stochrsi', 'atr'].filter(k => activeOverlays[k]).length;

  const toolLabel = drawingTool === 'pen' ? 'Freehand'
    : drawingTool === 'hline' ? 'H-Line'
    : drawingTool === 'rect' ? 'Rectangle'
    : drawingTool === 'fib-manual' ? 'Fibonacci'
    : drawingTool === 'eraser' ? 'Eraser'
    : 'Line';

  const canvasInteractive = drawingTool !== 'none';

  return (
    <div className="relative w-full h-full bg-[#050507]">
      {loading && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#050507]">
          <div className="flex flex-col items-center gap-4">
            <div className="relative">
              <div className="h-10 w-10 rounded-full border-2 border-zinc-800/60 border-t-amber-500 animate-spin" />
              <div className="absolute inset-0 h-10 w-10 rounded-full border-2 border-transparent border-t-amber-500/20 animate-spin" style={{ animationDelay: '0.15s' }} />
            </div>
            <span className="text-xs text-zinc-600 font-semibold tracking-wide">Loading {symbol}...</span>
          </div>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#050507]">
          <p className="text-sm text-rose-400 bg-rose-500/5 px-5 py-2.5 rounded-xl border border-rose-500/10 font-medium">{error}</p>
        </div>
      )}

      {/* ═══ Price Info HUD ═══ */}
      {priceInfo && !loading && (
        <div className="absolute top-3 left-3 z-10 pointer-events-none">
          <div className="flex items-baseline gap-2.5 glass rounded-xl px-3.5 py-2 border border-zinc-800/20">
            <span className="font-mono text-sm font-bold text-zinc-200 tracking-tight">{symbol}</span>
            <span className="font-mono text-[10px] text-zinc-600 font-semibold">{timeframe.toUpperCase()}</span>
            {chartType === 'heikin-ashi' && (
              <span className="text-[9px] text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded-md font-bold border border-amber-500/20">HA</span>
            )}
            <span className={`font-mono text-base font-bold ${
              priceInfo.change >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}>{fmtP(priceInfo.price)}</span>
            <span className={`font-mono text-[11px] font-bold ${priceInfo.change >= 0 ? 'text-emerald-400/70' : 'text-red-400/70'}`}>
              {priceInfo.change >= 0 ? '+' : ''}{fmtP(priceInfo.change)}
              ({priceInfo.changePercent >= 0 ? '+' : ''}{priceInfo.changePercent.toFixed(2)}%)
            </span>
          </div>
          <div className="flex gap-4 mt-1.5 px-1 text-[10px] text-zinc-600 font-mono font-medium">
            <span>H <span className="text-zinc-500">{fmtP(priceInfo.high)}</span></span>
            <span>L <span className="text-zinc-500">{fmtP(priceInfo.low)}</span></span>
            <span>Vol <span className="text-zinc-500">{fmt(priceInfo.volume)}</span></span>
            {lastTimestamp && (
              <span className="text-zinc-600">
                <span className="text-zinc-700">@</span> {lastTimestamp}
              </span>
            )}
          </div>
        </div>
      )}

      {/* ═══ Countdown Timer ═══ */}
      {countdown && !loading && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 pointer-events-none">
          <div className="flex items-center gap-2 glass rounded-lg px-3 py-1.5 border border-zinc-800/20">
            <div className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-countdown" />
            <span className="font-mono text-[11px] font-bold text-zinc-400">
              Next close
            </span>
            <span className="font-mono text-sm font-bold text-amber-400 tabular-nums tracking-wider">
              {countdown}
            </span>
          </div>
        </div>
      )}

      {/* ═══ S/R + S/D Legend ═══ */}
      {(activeOverlays?.sr || activeOverlays?.sd) && !loading && (
        <div className="absolute top-14 left-3 z-10 pointer-events-none">
          <div className="flex items-center gap-3 glass rounded-lg px-3 py-1.5 border border-zinc-800/20">
            {activeOverlays?.sr && (
              <>
                <div className="flex items-center gap-1.5">
                  <div className="w-4 h-[2px] bg-blue-500 rounded-full" />
                  <span className="text-[10px] text-blue-400 font-semibold">Support</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="w-4 h-[2px] bg-orange-500 rounded-full" />
                  <span className="text-[10px] text-orange-400 font-semibold">Resistance</span>
                </div>
              </>
            )}
            {activeOverlays?.sr && activeOverlays?.sd && <div className="w-px h-3 bg-zinc-700" />}
            {activeOverlays?.sd && (
              <>
                <div className="flex items-center gap-1.5">
                  <div className="w-4 h-[2px] border-t border-dashed border-cyan-400" />
                  <span className="text-[10px] text-cyan-400 font-semibold">Demand</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="w-4 h-[2px] border-t border-dashed border-fuchsia-400" />
                  <span className="text-[10px] text-fuchsia-400 font-semibold">Supply</span>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ═══ Live Candle Indicator ═══ */}
      {liveCandle && !loading && (
        <div className="absolute bottom-3 left-3 z-10 pointer-events-none">
          <div className={`flex items-center gap-2 glass rounded-lg px-3 py-1.5 border transition-colors duration-300 ${
            liveCandle.close >= liveCandle.open
              ? 'border-emerald-500/20'
              : 'border-red-500/20'
          }`}>
            <div className="relative">
              <div className={`h-2 w-2 rounded-full ${
                liveCandle.close >= liveCandle.open ? 'bg-emerald-400' : 'bg-red-400'
              }`} />
              <div className={`absolute inset-0 h-2 w-2 rounded-full animate-pulse-ring ${
                liveCandle.close >= liveCandle.open ? 'bg-emerald-400' : 'bg-red-400'
              }`} />
            </div>
            <span className="text-[10px] text-zinc-500 font-semibold">LIVE</span>
            <span className={`font-mono text-[11px] font-bold ${
              liveCandle.close >= liveCandle.open ? 'text-emerald-400' : 'text-red-400'
            }`}>
              O {fmtP(liveCandle.open)} H {fmtP(liveCandle.high)} L {fmtP(liveCandle.low)} C {fmtP(liveCandle.close)}
            </span>
          </div>
        </div>
      )}

      {/* ═══ Drawing Tool Badge ═══ */}
      {drawingTool !== 'none' && (
        <div className="absolute top-3 right-3 z-10 pointer-events-none">
          <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
            drawingTool === 'eraser'
              ? 'bg-rose-500/8 text-rose-400 border-rose-500/20'
              : 'bg-amber-500/8 text-amber-400 border-amber-500/20'
          }`}>
            <div className={`h-1.5 w-1.5 rounded-full animate-pulse ${
              drawingTool === 'eraser' ? 'bg-rose-400' : 'bg-amber-400'
            }`} />
            {toolLabel}
          </div>
        </div>
      )}

      {drawingsRef.current.length > 0 && drawingTool !== 'none' && (
        <div className="absolute bottom-3 right-3 z-10">
          <button
            onClick={() => { drawingsRef.current = []; renderDrawings(); }}
            className="text-[10px] text-zinc-500 glass px-2.5 py-1 rounded-lg border border-zinc-800/30 hover:text-zinc-300 hover:border-zinc-700/40 transition-all font-semibold"
          >
            Clear ({drawingsRef.current.length})
          </button>
        </div>
      )}

      {activeOscCount > 0 && (
        <div className="absolute left-0 right-0 border-t border-zinc-800/20 pointer-events-none z-[1]"
          style={{ bottom: `${oscLayout.mainBottom * 100}%` }} />
      )}

      <div ref={chartContainerRef} className="absolute inset-0" />
      <canvas
        ref={canvasRef}
        className={`absolute inset-0 ${canvasInteractive ? 'z-[5]' : 'pointer-events-none z-[5]'}`}
        style={{ cursor: drawingTool === 'eraser' ? 'crosshair' : drawingTool !== 'none' ? 'crosshair' : 'default' }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      />
    </div>
  );
}
