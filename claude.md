# AI Stock Analysis Web Dashboard

This repository contains the source code for an advanced browser-based technical analysis tool built for visualizing and calculating complex trading mechanics. The application is built with modern web technologies and offers a high-performance interactive charting experience.

## Project Scope
The application allows users to search or select a stock/asset and displays an interactive candlestick chart equipped with algorithmic price action overlays and standard technical indicators. Features include:
- **Price Action Mechanics**: Support and Resistance, Fair Value Gaps (FVG), Supply and Demand zones, and Trendlines.
- **Classic Indicators**: Relative Strength Index (RSI), Moving Average Convergence Divergence (MACD).
- **Core Engine**: A lightweight charting engine (e.g., `lightweight-charts`) for seamless historical data rendering and interactive overlays.

## Technical Architecture
- **Framework**: Next.js (App Router preferred) + React.
- **Styling**: Tailwind CSS for a premium, responsive, dark-mode focused financial interface.
- **Charting**: Lightweight Charts (by TradingView) for rendering candlesticks and overlays.
- **Technical Analysis**: `technicalindicators` library for RSI/MACD, complemented by custom Typescript algorithms to detect FVGs, Support/Resistance nodes, and Supply/Demand zones.

## Development Workflow
When executing new features or making changes, always adhere to the rules outlined in `rules.md`. Follow strict separation of concerns, keeping the price action calculation logic (pure functions) decoupled from the React rendering layer.
