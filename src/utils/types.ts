export interface OHLCV {
  time: number | string; // Unix timestamp in seconds or business day string '2022-12-31'
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}
