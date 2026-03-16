import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const symbol = searchParams.get('symbol');
  const interval = searchParams.get('interval') || '1d';
  const range = searchParams.get('range') || '1y';

  if (!symbol) {
    return NextResponse.json({ error: 'Symbol is required' }, { status: 400 });
  }

  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=${interval}&range=${range}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error('Proxy failed');

    const json = await response.json();
    const result = json.chart.result[0];

    const timestamps = result.timestamp;
    const quote = result.indicators.quote[0];

    const data = timestamps
      .map((time: number, index: number) => ({
        time: time,
        open: quote.open[index] ?? 0,
        high: quote.high[index] ?? 0,
        low: quote.low[index] ?? 0,
        close: quote.close[index] ?? 0,
        volume: quote.volume[index] ?? 0,
      }))
      .filter((d: any) => d.close > 0);

    return NextResponse.json(data);
  } catch (error) {
    console.error('Yahoo API error:', error);
    return NextResponse.json({ error: 'Failed to fetch Yahoo Finance' }, { status: 500 });
  }
}
