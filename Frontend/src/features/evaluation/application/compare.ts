import type { Population } from '../domain/evaluation'

export function compare(population: Population) {
  const ranked = population.scores.toSorted((a, b) => a.mae - b.mae)
  const accuracy = ranked[0]
  const baseline = ranked.find(score => score.model === 'previous_hour')
  if (!accuracy || !baseline || baseline.mae <= 0) throw new Error('Missing evaluation baseline')
  const busy = ranked.reduce((best, row) => row.shortfall < best.shortfall ? row : best)
  return {
    ranked, accuracy, busy, baseline,
    improvement: 100 * (baseline.mae - accuracy.mae) / baseline.mae,
    difference: accuracy.shortfall - busy.shortfall,
  }
}
