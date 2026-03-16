export type DrawingTool = 'none' | 'line' | 'hline' | 'rect' | 'pen' | 'fib-manual' | 'eraser';

export interface DrawingPoint {
  time: number;   // unix timestamp seconds
  price: number;
}

export interface Drawing {
  id: string;
  tool: DrawingTool;
  points: DrawingPoint[];
  color: string;
  lineWidth: number;
}
