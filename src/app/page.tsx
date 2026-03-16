'use client';

import { useState, useCallback } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import ChartWidget from '@/components/ChartWidget';
import { DrawingTool } from '@/utils/drawing-types';

export type OverlayId =
  | 'fvg' | 'sr' | 'sd' | 'trend' | 'ema' | 'ob' | 'vwap' | 'bb'
  | 'rsi' | 'macd' | 'liq' | 'fib' | 'stochrsi' | 'atr' | 'choch';

export type ChartType = 'candles' | 'heikin-ashi';

export default function Home() {
  const [symbol, setSymbol] = useState('BTCUSDT');
  const [activeOverlays, setActiveOverlays] = useState<Record<OverlayId, boolean>>({
    fvg: false,
    sr: false,
    sd: false,
    trend: false,
    ema: false,
    ob: false,
    vwap: false,
    bb: false,
    rsi: false,
    macd: false,
    liq: false,
    fib: false,
    stochrsi: false,
    atr: false,
    choch: false,
  });
  const [timeframe, setTimeframe] = useState('1d');
  const [chartType, setChartType] = useState<ChartType>('candles');
  const [drawingTool, setDrawingTool] = useState<DrawingTool>('none');

  const toggleOverlay = useCallback((id: string) => {
    setActiveOverlays((prev) => ({
      ...prev,
      [id]: !prev[id as OverlayId],
    }));
  }, []);

  return (
    <DashboardLayout
      symbol={symbol}
      setSymbol={setSymbol}
      activeOverlays={activeOverlays}
      toggleOverlay={toggleOverlay}
      timeframe={timeframe}
      setTimeframe={setTimeframe}
      chartType={chartType}
      setChartType={setChartType}
      drawingTool={drawingTool}
      setDrawingTool={setDrawingTool}
    >
      <ChartWidget
        symbol={symbol}
        activeOverlays={activeOverlays}
        timeframe={timeframe}
        chartType={chartType}
        drawingTool={drawingTool}
      />
    </DashboardLayout>
  );
}
