/** Descriptive statistics used by the analysis tools. All functions are pure. */

export function round(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  // `+ 0` turns -0 into 0 so it serializes cleanly.
  return Math.round(value * factor) / factor + 0;
}

export function mean(values: number[]): number {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/** Linear-interpolated quantile (same method as Excel PERCENTILE.INC / numpy default). */
export function quantile(sortedValues: number[], q: number): number {
  const position = (sortedValues.length - 1) * q;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const lowerValue = sortedValues[lower] as number;
  const upperValue = sortedValues[upper] as number;
  return lowerValue + (upperValue - lowerValue) * (position - lower);
}

/** Sample standard deviation (n − 1). Returns 0 for fewer than two values. */
export function standardDeviation(values: number[]): number {
  if (values.length < 2) return 0;
  const m = mean(values);
  const sumSquares = values.reduce((sum, v) => sum + (v - m) ** 2, 0);
  return Math.sqrt(sumSquares / (values.length - 1));
}

export interface Summary {
  count: number;
  min: number;
  max: number;
  mean: number;
  median: number;
  q1: number;
  q3: number;
  std_dev: number;
}

export function summarize(values: number[]): Summary | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return {
    count: sorted.length,
    min: sorted[0] as number,
    max: sorted[sorted.length - 1] as number,
    mean: round(mean(sorted)),
    median: round(quantile(sorted, 0.5)),
    q1: round(quantile(sorted, 0.25)),
    q3: round(quantile(sorted, 0.75)),
    std_dev: round(standardDeviation(sorted)),
  };
}

/** Pearson correlation coefficient. Returns null when it is undefined (n < 2 or no variance). */
export function pearson(x: number[], y: number[]): number | null {
  const n = x.length;
  if (n !== y.length || n < 2) return null;
  const meanX = mean(x);
  const meanY = mean(y);
  let covariance = 0;
  let varianceX = 0;
  let varianceY = 0;
  for (let i = 0; i < n; i++) {
    const dx = (x[i] as number) - meanX;
    const dy = (y[i] as number) - meanY;
    covariance += dx * dy;
    varianceX += dx * dx;
    varianceY += dy * dy;
  }
  const denominator = Math.sqrt(varianceX * varianceY);
  return denominator === 0 ? null : covariance / denominator;
}
