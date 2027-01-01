const definitions = [
  ['MAE', 'Mean absolute error in GB per target.'],
  ['RMSE', 'Root mean squared error penalizes large misses more.'],
  ['WAPE', 'Total absolute error divided by total actual traffic.'],
  ['Bias', 'Net forecast error as a share of actual traffic.'],
  ['Busy-hour bias', 'Bias calculated only across busy hours.'],
  ['Busy shortfall', 'Total GB above the forecast during busy hours.'],
]

export function MetricDefinitions({ operational }: { operational: boolean }) {
  const context = operational
    ? ['Test population', 'Includes targets with incomplete histories. Fusion uses XGBoost when the previous 24 hours are incomplete.']
    : ['Test population', 'All six forecasts use identical targets with complete 24-hour histories.']
  const note = operational
    ? ['Coverage comparison', 'Compare scores within this population. Shared Test excludes fallback targets.']
    : ['Paired comparisons', 'Paired intervals compare Fusion and each reference on the same days. Negative differences favor Fusion.']
  return <section className="panel border border-main/10">
    <h2 className="text-subtitle">How to read the scores</h2>
    <dl className="mt-3 divide-y divide-main/10">
      {[context,...definitions,note].map(([name,detail]) => <div key={name} className="grid gap-1 py-3 md:grid-cols-[12rem_1fr]">
        <dt className="font-bold text-highlight">{name}</dt><dd className="text-support">{detail}</dd>
      </div>)}
    </dl>
  </section>
}
