export function statistics(samples: number[]) {
  const sorted = [...samples].sort((a,b) => a-b)
  const average = sorted.reduce((sum,d) => sum+d, 0) / sorted.length
  const round = (n: number) => +n.toFixed(2)
  return {
    frames: sorted.length,
    fps: round(1000 / average),
    mean: round(average),
    p95: round(sorted[Math.ceil(sorted.length * .95) - 1]),
    max: round(sorted[sorted.length - 1]),
    missed: samples.reduce((sum, d) => sum + Math.max(0, Math.round(d * 60 / 1000) - 1), 0)
  }
}
