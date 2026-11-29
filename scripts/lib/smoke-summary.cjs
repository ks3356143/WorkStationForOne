function summarizeChecks(checks) {
  const skipped = checks.filter((check) => check.skipped === true)
  const failed = checks.filter((check) => check.skipped !== true && !check.ok)
  const passed = checks.filter((check) => check.skipped !== true && check.ok)
  return {
    total: checks.length,
    passed: passed.length,
    failed: failed.length,
    skipped: skipped.length
  }
}

module.exports = summarizeChecks
