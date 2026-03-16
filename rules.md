## Developer Rules & Guidelines

1. **Architecture & Strategy**:
    - Use Next.js 14+ with App Router.
    - Components must be highly modular. Separate the Chart (view layer) from data logic.
    - Use Server Components to fetch initial stock data, then pass it down to interactive Client Components (charts).

2. **Styling & UI Aesthetics**:
    - Enforce the use of Tailwind CSS.
    - The design must be premium, sleek, and high-contrast (Dark Mode first). Use subtle glassmorphism and modern typography (e.g., `Inter` or `Geist`).
    - Standard generic colors are forbidden. Utilize curated fintech/trading colors (e.g., Bullish: `text-emerald-400`, Bearish: `text-rose-500`).

3. **Charting Best Practices**:
    - Chart components (like `lightweight-charts`) are expensive to render. Memorize components (`React.memo`) and hook dependencies to avoid unnecessary re-renders.
    - Ensure window resize cleanup is accurately managed to avoid memory leaks.

4. **Algorithm & Data Handling**:
    - Time-series data must follow a strict Interface: `{ time: string | number, open: number, high: number, low: number, close: number, volume: number }`.
    - **Smart Overlays (FVG, S&R, Supply/Demand)**: All analytical logic must reside in separate `/utils/` or `/services/` files as pure TS/JS functions. They must take in OHLCV arrays and output drawable shapes coordinate arrays (lines, rectangles, markers) that the view layer simply consumes.

5. **AI Constraints**:
    - Never implement mock code just to "pass". Develop real, working algorithms. If fetching real Yahoo/Binance data is blocked by API keys, build a highly robust deterministic mock generator that simulates real market fractals.
