'use client';

import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  Search, Activity, LineChart, TrendingUp, Layers,
  BarChart3, Target, Gauge, X, Minus,
  CandlestickChart, PanelLeftClose, PanelLeft,
  MousePointer, RectangleHorizontal, Droplets,
  Percent, BarChart, Pencil, Eraser, GitBranch,
  Zap, Clock, ArrowUpRight, ArrowDownRight,
} from 'lucide-react';
import { DrawingTool } from '@/utils/drawing-types';
import { ChartType } from '@/app/page';

// ── Symbol database with aliases for fuzzy search ──

interface SymbolEntry {
  symbol: string;
  name: string;
  category: 'Crypto' | 'Stocks' | 'ETFs';
  aliases: string[];  // common misspellings, nicknames
}

const POPULAR_SYMBOLS: SymbolEntry[] = [
  { symbol: 'BTCUSDT', name: 'Bitcoin', category: 'Crypto', aliases: ['btc', 'bitcoin', 'bit'] },
  { symbol: 'ETHUSDT', name: 'Ethereum', category: 'Crypto', aliases: ['eth', 'ether', 'ethereum'] },
  { symbol: 'SOLUSDT', name: 'Solana', category: 'Crypto', aliases: ['sol', 'solana'] },
  { symbol: 'BNBUSDT', name: 'BNB', category: 'Crypto', aliases: ['bnb', 'binance'] },
  { symbol: 'XRPUSDT', name: 'XRP', category: 'Crypto', aliases: ['xrp', 'ripple'] },
  { symbol: 'ADAUSDT', name: 'Cardano', category: 'Crypto', aliases: ['ada', 'cardano'] },
  { symbol: 'DOGEUSDT', name: 'Dogecoin', category: 'Crypto', aliases: ['doge', 'dogecoin'] },
  { symbol: 'AVAXUSDT', name: 'Avalanche', category: 'Crypto', aliases: ['avax', 'avalanche'] },
  { symbol: 'DOTUSDT', name: 'Polkadot', category: 'Crypto', aliases: ['dot', 'polkadot'] },
  { symbol: 'MATICUSDT', name: 'Polygon', category: 'Crypto', aliases: ['matic', 'polygon'] },
  { symbol: 'LINKUSDT', name: 'Chainlink', category: 'Crypto', aliases: ['link', 'chainlink'] },
  { symbol: 'LTCUSDT', name: 'Litecoin', category: 'Crypto', aliases: ['ltc', 'litecoin'] },
  { symbol: 'AAVEUSDT', name: 'Aave', category: 'Crypto', aliases: ['aave'] },
  { symbol: 'UNIUSDT', name: 'Uniswap', category: 'Crypto', aliases: ['uni', 'uniswap'] },
  { symbol: 'AAPL', name: 'Apple Inc.', category: 'Stocks', aliases: ['apple', 'aaple', 'aple', 'appl', 'aplle'] },
  { symbol: 'MSFT', name: 'Microsoft', category: 'Stocks', aliases: ['microsoft', 'msft', 'micro'] },
  { symbol: 'GOOGL', name: 'Alphabet', category: 'Stocks', aliases: ['google', 'alphabet', 'goog', 'gogle'] },
  { symbol: 'AMZN', name: 'Amazon', category: 'Stocks', aliases: ['amazon', 'amzon', 'amazn'] },
  { symbol: 'TSLA', name: 'Tesla', category: 'Stocks', aliases: ['tesla', 'tesle', 'tsla'] },
  { symbol: 'NVDA', name: 'NVIDIA', category: 'Stocks', aliases: ['nvidia', 'nvdia', 'nvida'] },
  { symbol: 'META', name: 'Meta Platforms', category: 'Stocks', aliases: ['meta', 'facebook', 'fb'] },
  { symbol: 'JPM', name: 'JPMorgan Chase', category: 'Stocks', aliases: ['jpmorgan', 'jpm', 'chase'] },
  { symbol: 'AMD', name: 'AMD', category: 'Stocks', aliases: ['amd', 'advanced micro'] },
  { symbol: 'NFLX', name: 'Netflix', category: 'Stocks', aliases: ['netflix', 'nflx', 'netflex'] },
  { symbol: 'SPY', name: 'S&P 500 ETF', category: 'ETFs', aliases: ['spy', 'sp500', 's&p'] },
  { symbol: 'QQQ', name: 'Nasdaq 100 ETF', category: 'ETFs', aliases: ['qqq', 'nasdaq'] },
  { symbol: 'IWM', name: 'Russell 2000 ETF', category: 'ETFs', aliases: ['iwm', 'russell'] },
  { symbol: 'GLD', name: 'Gold ETF', category: 'ETFs', aliases: ['gld', 'gold'] },
];

// ── Fuzzy search with edit distance ──

function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

function fuzzyScore(query: string, entry: SymbolEntry): number {
  const q = query.toLowerCase();
  if (!q) return 0;

  // Exact matches get top score
  if (entry.symbol.toLowerCase() === q) return 100;
  if (entry.name.toLowerCase() === q) return 95;

  // Starts-with gets very high score
  if (entry.symbol.toLowerCase().startsWith(q)) return 90;
  if (entry.name.toLowerCase().startsWith(q)) return 85;

  // Contains gets moderate score
  if (entry.symbol.toLowerCase().includes(q)) return 75;
  if (entry.name.toLowerCase().includes(q)) return 70;

  // Check aliases (exact, starts-with, contains)
  for (const alias of entry.aliases) {
    if (alias === q) return 88;
    if (alias.startsWith(q)) return 80;
    if (alias.includes(q)) return 65;
  }

  // Fuzzy match with edit distance (allow 1-2 typos)
  const maxDist = q.length <= 3 ? 1 : 2;
  const targets = [entry.symbol.toLowerCase(), entry.name.toLowerCase(), ...entry.aliases];
  let bestDist = Infinity;
  for (const t of targets) {
    // Check edit distance on substrings for partial fuzzy
    if (t.length >= q.length) {
      for (let i = 0; i <= t.length - q.length; i++) {
        const sub = t.substring(i, i + q.length);
        const d = levenshtein(q, sub);
        if (d < bestDist) bestDist = d;
      }
    }
    const fullDist = levenshtein(q, t);
    if (fullDist < bestDist) bestDist = fullDist;
  }

  if (bestDist <= maxDist) return 60 - bestDist * 10;
  return -1; // No match
}

function highlightMatch(text: string, query: string): React.ReactNode {
  if (!query) return text;
  const q = query.toLowerCase();
  const idx = text.toLowerCase().indexOf(q);
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <span className="text-amber-400 font-semibold">{text.slice(idx, idx + q.length)}</span>
      {text.slice(idx + q.length)}
    </>
  );
}

// ── Category icons / colors ──

const CATEGORY_STYLES: Record<string, { color: string; bg: string }> = {
  Crypto: { color: 'text-amber-400', bg: 'bg-amber-500/10' },
  Stocks: { color: 'text-indigo-400', bg: 'bg-indigo-500/10' },
  ETFs: { color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
};

const TIMEFRAMES = [
  { value: '1m', label: '1m' },
  { value: '5m', label: '5m' },
  { value: '15m', label: '15m' },
  { value: '1h', label: '1H' },
  { value: '4h', label: '4H' },
  { value: '1d', label: '1D' },
  { value: '1w', label: '1W' },
];

interface ToolConfig {
  id: string;
  label: string;
  shortLabel: string;
  icon: React.ElementType;
  group: 'price-action' | 'overlays' | 'oscillators';
}

const TOOLS: ToolConfig[] = [
  { id: 'fvg', label: 'Fair Value Gaps', shortLabel: 'FVG', icon: Layers, group: 'price-action' },
  { id: 'sr', label: 'Support & Resistance', shortLabel: 'S&R', icon: Activity, group: 'price-action' },
  { id: 'sd', label: 'Supply & Demand', shortLabel: 'S&D', icon: Target, group: 'price-action' },
  { id: 'ob', label: 'Order Blocks', shortLabel: 'OB', icon: CandlestickChart, group: 'price-action' },
  { id: 'liq', label: 'Liquidity Sweeps', shortLabel: 'LIQ', icon: Droplets, group: 'price-action' },
  { id: 'fib', label: 'Fibonacci Auto', shortLabel: 'FIB', icon: Percent, group: 'price-action' },
  { id: 'choch', label: 'CHoCH / BOS', shortLabel: 'CHoCH', icon: GitBranch, group: 'price-action' },
  { id: 'trend', label: 'Trendlines', shortLabel: 'Trend', icon: TrendingUp, group: 'overlays' },
  { id: 'ema', label: 'EMA (20/50/200)', shortLabel: 'EMA', icon: LineChart, group: 'overlays' },
  { id: 'vwap', label: 'VWAP', shortLabel: 'VWAP', icon: BarChart3, group: 'overlays' },
  { id: 'bb', label: 'Bollinger Bands', shortLabel: 'BB', icon: Gauge, group: 'overlays' },
  { id: 'rsi', label: 'RSI (14)', shortLabel: 'RSI', icon: LineChart, group: 'oscillators' },
  { id: 'macd', label: 'MACD', shortLabel: 'MACD', icon: LineChart, group: 'oscillators' },
  { id: 'stochrsi', label: 'Stochastic RSI', shortLabel: 'StochRSI', icon: BarChart, group: 'oscillators' },
  { id: 'atr', label: 'ATR (14)', shortLabel: 'ATR', icon: LineChart, group: 'oscillators' },
];

const GROUP_LABELS: Record<string, string> = {
  'price-action': 'Price Action',
  'overlays': 'Overlays',
  'oscillators': 'Oscillators',
};

const DRAWING_TOOLS: { tool: DrawingTool; label: string; icon: React.ElementType }[] = [
  { tool: 'none', label: 'Cursor', icon: MousePointer },
  { tool: 'line', label: 'Trend Line', icon: TrendingUp },
  { tool: 'hline', label: 'Horizontal Line', icon: Minus },
  { tool: 'rect', label: 'Rectangle', icon: RectangleHorizontal },
  { tool: 'pen', label: 'Freehand Draw', icon: Pencil },
  { tool: 'fib-manual', label: 'Fibonacci', icon: Percent },
  { tool: 'eraser', label: 'Eraser', icon: Eraser },
];

interface DashboardLayoutProps {
  children: React.ReactNode;
  symbol: string;
  setSymbol: (sym: string) => void;
  activeOverlays: Record<string, boolean>;
  toggleOverlay: (id: string) => void;
  timeframe: string;
  setTimeframe: (tf: string) => void;
  chartType: ChartType;
  setChartType: (ct: ChartType) => void;
  drawingTool: DrawingTool;
  setDrawingTool: (dt: DrawingTool) => void;
}

export default function DashboardLayout({
  children,
  symbol,
  setSymbol,
  activeOverlays,
  toggleOverlay,
  timeframe,
  setTimeframe,
  chartType,
  setChartType,
  drawingTool,
  setDrawingTool,
}: DashboardLayoutProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const searchRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // ── Live price ticker state ──
  const [livePrice, setLivePrice] = useState<number | null>(null);
  const [prevPrice, setPrevPrice] = useState<number | null>(null);
  const [priceFlash, setPriceFlash] = useState<'up' | 'down' | null>(null);

  // ── Fuzzy-filtered & scored results ──
  const searchResults = useMemo(() => {
    if (searchQuery.length === 0) {
      return POPULAR_SYMBOLS.map(s => ({ ...s, score: 0 }));
    }
    return POPULAR_SYMBOLS
      .map(s => ({ ...s, score: fuzzyScore(searchQuery, s) }))
      .filter(s => s.score > 0)
      .sort((a, b) => b.score - a.score);
  }, [searchQuery]);

  const groupedResults = useMemo(() => {
    return searchResults.reduce((acc, s) => {
      if (!acc[s.category]) acc[s.category] = [];
      acc[s.category].push(s);
      return acc;
    }, {} as Record<string, typeof searchResults>);
  }, [searchResults]);

  const flatFiltered = useMemo(() => Object.values(groupedResults).flat(), [groupedResults]);

  // ── Live WebSocket price for current symbol (crypto only) ──
  useEffect(() => {
    const isCrypto = symbol.endsWith('USDT') || symbol.endsWith('BUSD') || symbol.endsWith('BTC') || symbol.endsWith('ETH');
    if (!isCrypto) {
      setLivePrice(null);
      return;
    }

    const wsSymbol = symbol.toLowerCase();
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout>;

    function connect() {
      ws = new WebSocket(`wss://stream.binance.com:9443/ws/${wsSymbol}@trade`);
      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          const price = parseFloat(data.p);
          setLivePrice(prev => {
            if (prev !== null && prev !== price) {
              setPrevPrice(prev);
              setPriceFlash(price > prev ? 'up' : 'down');
              setTimeout(() => setPriceFlash(null), 600);
            }
            return price;
          });
        } catch {}
      };
      ws.onclose = () => {
        reconnectTimer = setTimeout(connect, 3000);
      };
      ws.onerror = () => {
        ws?.close();
      };
    }

    connect();

    return () => {
      ws?.close();
      clearTimeout(reconnectTimer);
      setLivePrice(null);
      setPrevPrice(null);
    };
  }, [symbol]);

  const handleSelect = useCallback((sym: string) => {
    setSymbol(sym);
    setSearchQuery('');
    setSearchOpen(false);
    setHighlightedIdx(-1);
    inputRef.current?.blur();
  }, [setSymbol]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      if (highlightedIdx >= 0 && highlightedIdx < flatFiltered.length) {
        handleSelect(flatFiltered[highlightedIdx].symbol);
      } else {
        const q = searchQuery.trim().toUpperCase();
        if (q) handleSelect(q);
      }
    } else if (e.key === 'Escape') {
      setSearchOpen(false);
      setHighlightedIdx(-1);
      inputRef.current?.blur();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx(prev => Math.min(prev + 1, flatFiltered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx(prev => Math.max(prev - 1, 0));
    }
  }, [searchQuery, handleSelect, highlightedIdx, flatFiltered]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
        setHighlightedIdx(-1);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setSearchOpen(true);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => { setHighlightedIdx(-1); }, [searchQuery]);

  const activeCount = Object.values(activeOverlays).filter(Boolean).length;

  const fmtLive = (n: number) => {
    if (n >= 10000) return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (n >= 1) return n.toFixed(2);
    return n.toFixed(6);
  };

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-[#050507] text-zinc-100 font-sans">
      {/* ═══ Top Header ═══ */}
      <header className="flex h-12 items-center justify-between border-b border-zinc-800/40 glass px-4">
        <div className="flex items-center gap-2.5 min-w-[180px]">
          <button
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-800/60 hover:text-zinc-300 transition-all duration-150"
          >
            {sidebarCollapsed ? <PanelLeft className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
          <div className="flex items-center gap-2">
            <div className="relative flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500/20 to-amber-600/10 text-amber-400 border border-amber-500/20">
              <Zap className="h-3.5 w-3.5" />
              <div className="absolute inset-0 rounded-lg bg-amber-500/5 animate-pulse" />
            </div>
            <span className="text-sm font-bold tracking-tight text-gradient-gold">AlphaChart</span>
          </div>
        </div>

        {/* ═══ Search Bar ═══ */}
        <div className="flex flex-1 items-center justify-center px-8" ref={searchRef}>
          <div className="relative w-full max-w-lg">
            <div className={`relative flex items-center transition-all duration-200 ${
              searchOpen ? 'glow-gold' : ''
            }`}>
              <Search className={`absolute left-3.5 h-4 w-4 z-10 transition-colors duration-200 ${
                searchOpen ? 'text-amber-400' : 'text-zinc-600'
              }`} />
              <input
                ref={inputRef}
                type="text"
                placeholder={`Search stocks, crypto, ETFs...`}
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (!searchOpen) setSearchOpen(true);
                }}
                onKeyDown={handleKeyDown}
                className="w-full rounded-xl border border-zinc-800/60 bg-zinc-900/50 py-2 pl-10 pr-20 text-sm text-zinc-100 outline-none transition-all duration-200 focus:border-amber-500/30 focus:bg-zinc-900/80 placeholder:text-zinc-600 focus-ring font-medium"
              />
              {!searchOpen && (
                <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                  <kbd className="hidden sm:inline-flex h-5 items-center rounded-md border border-zinc-700/60 bg-zinc-800/40 px-1.5 text-[10px] font-medium text-zinc-500 font-mono">
                    ⌘K
                  </kbd>
                </div>
              )}
              {searchOpen && searchQuery && (
                <button
                  onClick={() => { setSearchQuery(''); inputRef.current?.focus(); }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 z-10 p-0.5 rounded-md hover:bg-zinc-800/60 transition-colors"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* ═══ Search Dropdown ═══ */}
            {searchOpen && (
              <div className="absolute top-full left-0 right-0 mt-2 max-h-[420px] overflow-y-auto rounded-xl border border-zinc-800/60 glass shadow-2xl shadow-black/60 z-50 scrollbar-thin animate-slide-down">
                {/* Header */}
                <div className="sticky top-0 z-10 px-4 py-2.5 border-b border-zinc-800/40 glass">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
                      {searchQuery ? `${searchResults.length} results` : 'Popular'}
                    </span>
                    {searchQuery && (
                      <span className="text-[10px] text-zinc-600 font-mono">
                        fuzzy search enabled
                      </span>
                    )}
                  </div>
                </div>

                {searchQuery.length > 0 && searchResults.length === 0 ? (
                  <div className="p-8 text-center">
                    <div className="text-2xl mb-2 opacity-30">
                      <Search className="h-8 w-8 mx-auto text-zinc-600" />
                    </div>
                    <p className="text-sm text-zinc-500 font-medium">No matches for &ldquo;{searchQuery}&rdquo;</p>
                    <p className="text-[11px] text-zinc-600 mt-1">Press Enter to search as a custom symbol</p>
                  </div>
                ) : (
                  (() => {
                    let globalIdx = 0;
                    return Object.entries(groupedResults).map(([category, symbols]) => {
                      const style = CATEGORY_STYLES[category] || { color: 'text-zinc-400', bg: 'bg-zinc-500/10' };
                      return (
                        <div key={category}>
                          <div className="sticky top-[42px] z-10 px-4 py-1.5 border-b border-zinc-800/20 glass-subtle">
                            <span className={`text-[10px] font-bold uppercase tracking-widest ${style.color}`}>
                              {category}
                            </span>
                          </div>
                          {symbols.map((s) => {
                            const idx = globalIdx++;
                            const isHighlighted = idx === highlightedIdx;
                            const isActive = s.symbol === symbol;
                            return (
                              <button
                                key={s.symbol}
                                onClick={() => handleSelect(s.symbol)}
                                onMouseEnter={() => setHighlightedIdx(idx)}
                                className={`w-full flex items-center justify-between px-4 py-2.5 text-sm transition-all duration-100 group ${
                                  isHighlighted
                                    ? 'bg-amber-500/8 border-l-2 border-amber-400'
                                    : isActive
                                    ? 'bg-amber-500/5 border-l-2 border-amber-500/30'
                                    : 'border-l-2 border-transparent hover:bg-zinc-800/30'
                                }`}
                              >
                                <div className="flex items-center gap-3">
                                  <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${style.bg} ${style.color} text-[10px] font-bold font-mono`}>
                                    {s.symbol.slice(0, 2)}
                                  </div>
                                  <div className="flex flex-col items-start">
                                    <span className={`font-mono font-semibold text-xs ${isHighlighted ? 'text-amber-300' : 'text-zinc-200'}`}>
                                      {highlightMatch(s.symbol, searchQuery)}
                                    </span>
                                    <span className="text-zinc-500 text-[11px]">
                                      {highlightMatch(s.name, searchQuery)}
                                    </span>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  {isActive && (
                                    <span className="text-[10px] text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md font-bold border border-amber-500/20">
                                      ACTIVE
                                    </span>
                                  )}
                                  {searchQuery && 'score' in s && (
                                    <span className="text-[9px] text-zinc-600 font-mono opacity-0 group-hover:opacity-100 transition-opacity">
                                      {Math.round(s.score)}%
                                    </span>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      );
                    });
                  })()
                )}

                {/* Footer hint */}
                <div className="sticky bottom-0 px-4 py-2 border-t border-zinc-800/40 glass-subtle">
                  <div className="flex items-center gap-4 text-[10px] text-zinc-600">
                    <span className="flex items-center gap-1"><kbd className="px-1 py-0.5 rounded bg-zinc-800/60 border border-zinc-700/40 font-mono">↑↓</kbd> navigate</span>
                    <span className="flex items-center gap-1"><kbd className="px-1 py-0.5 rounded bg-zinc-800/60 border border-zinc-700/40 font-mono">↵</kbd> select</span>
                    <span className="flex items-center gap-1"><kbd className="px-1 py-0.5 rounded bg-zinc-800/60 border border-zinc-700/40 font-mono">esc</kbd> close</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ═══ Right: Live ticker + Chart type ═══ */}
        <div className="min-w-[280px] flex items-center justify-end gap-3">
          {/* Chart type toggle */}
          <div className="flex items-center rounded-lg border border-zinc-800/40 bg-zinc-900/30 overflow-hidden">
            <button
              onClick={() => setChartType('candles')}
              className={`px-2.5 py-1 text-[11px] font-semibold transition-all duration-150 ${
                chartType === 'candles'
                  ? 'bg-zinc-800/80 text-zinc-100 shadow-inner'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              Candles
            </button>
            <button
              onClick={() => setChartType('heikin-ashi')}
              className={`px-2.5 py-1 text-[11px] font-semibold transition-all duration-150 ${
                chartType === 'heikin-ashi'
                  ? 'bg-zinc-800/80 text-zinc-100 shadow-inner'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              HA
            </button>
          </div>

          {/* Live price ticker */}
          <div className={`flex items-center gap-2 px-3 py-1 rounded-lg border transition-all duration-300 ${
            priceFlash === 'up'
              ? 'border-emerald-500/30 bg-emerald-500/5 animate-ticker-up'
              : priceFlash === 'down'
              ? 'border-red-500/30 bg-red-500/5 animate-ticker-down'
              : 'border-zinc-800/40 bg-zinc-900/30'
          }`}>
            <span className="font-mono text-xs font-bold text-zinc-300">{symbol}</span>
            {livePrice !== null && (
              <>
                <span className={`font-mono text-xs font-bold transition-colors duration-200 ${
                  prevPrice !== null && livePrice > prevPrice ? 'text-emerald-400' :
                  prevPrice !== null && livePrice < prevPrice ? 'text-red-400' : 'text-zinc-200'
                }`}>
                  {fmtLive(livePrice)}
                </span>
                {prevPrice !== null && livePrice !== prevPrice && (
                  livePrice > prevPrice
                    ? <ArrowUpRight className="h-3 w-3 text-emerald-400" />
                    : <ArrowDownRight className="h-3 w-3 text-red-400" />
                )}
              </>
            )}
          </div>

          {/* Live status */}
          <div className="flex items-center gap-1.5">
            <div className="relative">
              <div className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <div className="absolute inset-0 h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse-ring" />
            </div>
            <span className="text-[10px] text-zinc-500 font-semibold uppercase tracking-wider">Live</span>
          </div>
        </div>
      </header>

      {/* ═══ Timeframe + Active Overlays Bar ═══ */}
      <div className="flex h-9 items-center border-b border-zinc-800/30 bg-[#08080b] px-4 gap-1">
        {TIMEFRAMES.map((tf) => (
          <button
            key={tf.value}
            onClick={() => setTimeframe(tf.value)}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all duration-150 ${
              timeframe === tf.value
                ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20 shadow-sm'
                : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800/30 border border-transparent'
            }`}
          >
            {tf.label}
          </button>
        ))}
        <div className="h-4 w-px bg-zinc-800/40 mx-2" />
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-thin flex-1">
          {TOOLS.filter(t => activeOverlays[t.id]).map(t => (
            <button
              key={t.id}
              onClick={() => toggleOverlay(t.id)}
              className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-500/8 text-amber-400 border border-amber-500/15 hover:bg-amber-500/15 transition-all duration-150 group whitespace-nowrap"
            >
              {t.shortLabel}
              <X className="h-2.5 w-2.5 opacity-0 group-hover:opacity-100 transition-opacity" />
            </button>
          ))}
          {activeCount === 0 && (
            <span className="text-[11px] text-zinc-700 italic">No overlays active</span>
          )}
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* ═══ Left Sidebar ═══ */}
        <aside
          className={`flex-shrink-0 border-r border-zinc-800/30 bg-[#08080b] overflow-y-auto scrollbar-thin transition-all duration-250 ${
            sidebarCollapsed ? 'w-12' : 'w-52'
          }`}
        >
          <div className={`${sidebarCollapsed ? 'p-1.5' : 'p-3'}`}>
            {/* Drawing Tools */}
            <div className="mb-3">
              {!sidebarCollapsed && (
                <h3 className="mb-2 text-[10px] font-bold uppercase tracking-[0.15em] text-zinc-600 px-2">
                  Drawing
                </h3>
              )}
              <div className="flex flex-col gap-0.5">
                {DRAWING_TOOLS.map((dt) => {
                  const Icon = dt.icon;
                  const isActive = drawingTool === dt.tool;
                  return (
                    <button
                      key={dt.tool}
                      onClick={() => setDrawingTool(dt.tool)}
                      title={dt.label}
                      className={`flex items-center gap-2.5 rounded-lg text-xs font-medium transition-all duration-150 ${
                        sidebarCollapsed ? 'justify-center p-2' : 'px-2.5 py-1.5'
                      } ${
                        isActive
                          ? dt.tool === 'eraser'
                            ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                            : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                          : 'text-zinc-500 hover:bg-zinc-800/30 hover:text-zinc-300 border border-transparent'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 flex-shrink-0" />
                      {!sidebarCollapsed && <span>{dt.label}</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="h-px bg-gradient-to-r from-transparent via-zinc-800/40 to-transparent my-3" />

            {/* Analysis Tools */}
            {Object.entries(GROUP_LABELS).map(([groupKey, groupLabel]) => {
              const groupTools = TOOLS.filter(t => t.group === groupKey);
              return (
                <div key={groupKey} className="mb-3">
                  {!sidebarCollapsed && (
                    <h3 className="mb-2 text-[10px] font-bold uppercase tracking-[0.15em] text-zinc-600 px-2">
                      {groupLabel}
                    </h3>
                  )}
                  <div className="flex flex-col gap-0.5">
                    {groupTools.map((tool) => {
                      const Icon = tool.icon;
                      const isActive = activeOverlays[tool.id];
                      return (
                        <button
                          key={tool.id}
                          onClick={() => toggleOverlay(tool.id)}
                          title={tool.label}
                          className={`flex items-center gap-2.5 rounded-lg text-xs font-medium transition-all duration-150 ${
                            sidebarCollapsed ? 'justify-center p-2' : 'px-2.5 py-1.5'
                          } ${
                            isActive
                              ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                              : 'text-zinc-500 hover:bg-zinc-800/30 hover:text-zinc-300 border border-transparent'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5 flex-shrink-0" />
                          {!sidebarCollapsed && <span>{tool.label}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* ═══ Main Chart Area ═══ */}
        <main className="flex-1 relative bg-[#050507] overflow-hidden">
          <div className="h-full w-full">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
