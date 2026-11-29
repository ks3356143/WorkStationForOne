function walkNumbers(value, path, failures) {
  if (typeof value === 'number' && !Number.isFinite(value)) failures.push(`${path} must be finite`)
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value))
      walkNumbers(child, path ? `${path}.${key}` : key, failures)
  }
}

function collectPerfFailures(result) {
  const failures = []
  if (!result || typeof result !== 'object') return ['result must be an object']
  walkNumbers(result, '', failures)
  for (const [name, count] of Object.entries({ notes: 800, tasks: 500, messages: 150 })) {
    if (result.seed?.[name] !== count) failures.push(`seed.${name} must equal ${count}`)
  }
  const frameMetrics = [
    ...['notes', 'tasks', 'agent'].map((name) => [name, result.scroll?.[name]]),
    ['autoAnimate.addRemove', result.autoAnimate?.addRemove]
  ]
  for (const [name, sample] of frameMetrics) {
    const path = name.startsWith('autoAnimate') ? name : `scroll.${name}`
    if (!(sample?.frames >= 10)) failures.push(`${path}.frames must be >= 10`)
    if (sample?.jank !== 0) failures.push(`${path}.jank must equal 0`)
    for (const metric of ['avg', 'p95']) {
      if (
        !(
          typeof sample?.[metric] === 'number' &&
          Number.isFinite(sample[metric]) &&
          sample[metric] <= 20
        )
      ) {
        failures.push(`${path}.${metric} must be <= 20`)
      }
    }
  }
  if (result.longtasks?.observed !== true) failures.push('longtasks observer was unavailable')
  if (result.longtasks?.count !== 0) failures.push('longtasks.count must equal 0')
  for (const name of ['today', 'tasks', 'notes', 'learning']) {
    if (!(result.interaction?.viewSwitch?.[name] <= 120)) {
      failures.push(`interaction.viewSwitch.${name} must be <= 120`)
    }
  }
  const taskToggleMs = result.interaction?.taskToggleMs
  if (typeof taskToggleMs !== 'number' || !Number.isFinite(taskToggleMs)) {
    failures.push('interaction.taskToggleMs must be a finite number')
  } else if (taskToggleMs > 50) {
    failures.push('interaction.taskToggleMs must be <= 50')
  }
  if (!(result.interaction?.graph400Ms < 50)) {
    failures.push('interaction.graph400Ms must be < 50')
  }
  const graph400ReadyMs = result.interaction?.graph400ReadyMs
  if (typeof graph400ReadyMs !== 'number' || !Number.isFinite(graph400ReadyMs)) {
    failures.push('interaction.graph400ReadyMs must be a finite number')
  } else if (graph400ReadyMs > 250) {
    failures.push('interaction.graph400ReadyMs must be <= 250')
  }
  if (result.interaction?.graph400LongTasks !== 0) {
    failures.push('interaction.graph400LongTasks must equal 0')
  }
  if (!Array.isArray(result.renderErrors) || result.renderErrors.length) {
    failures.push('renderErrors must be empty')
  }
  return failures
}

module.exports = collectPerfFailures
