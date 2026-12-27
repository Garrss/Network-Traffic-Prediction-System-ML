import type { Mode, Population, Report } from '../domain/scenario'

export function selectScenario(report: Report, population: Population, limit: Exclude<Mode, 'matched'>) {
  const scenario = report.scenarios.find(s => s.population === population && s.limit === limit)
  const fusion = scenario?.rows.find(r => r.policy === 'fusion')
  const winner = scenario?.rows.find(r => r.policy === scenario.winner)
  if (!scenario || !fusion || !winner) throw new Error('Incomplete reservation scenario')
  return { scenario, fusion, winner, differencePP: (fusion.rate - limit) * 100 }
}

export function matchedWaste(report: Report) {
  const scale = Math.max(...report.matched.map(r => r.waste))
  const panels = [0.01, 0.05].map(limit => {
    const rows = report.matched.filter(r => r.limit === limit).sort((a, b) => a.waste - b.waste)
    const best = rows[0]
    const fusion = rows.find(r => r.policy === 'fusion')
    if (!best || !fusion) throw new Error('Missing matched waste results')
    return { limit, rows, best, difference: fusion.waste - best.waste }
  })
  return { panels, scale }
}
