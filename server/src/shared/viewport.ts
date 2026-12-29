/**
 * Quantises viewport sizes into 256px buckets. Without this, every slightly different
 * window size produced another full-size derivative and the cache grew without bound.
 */
export function bucketViewport(value: number, maxResolution: number): number {
  const clamped = Math.max(1, Math.min(Math.round(value) || maxResolution, maxResolution));
  return Math.max(256, Math.min(maxResolution, Math.ceil(clamped / 256) * 256));
}
