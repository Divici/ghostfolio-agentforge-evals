export function toPercent(passed, total) {
  if (!total || total <= 0) {
    return 0;
  }

  return Number(((passed / total) * 100).toFixed(2));
}

function aggregate(rows, key) {
  const grouped = {};

  for (const row of rows) {
    const value = row[key] ?? 'uncategorized';
    if (!grouped[value]) {
      grouped[value] = { passed: 0, total: 0 };
    }

    grouped[value].total += 1;
    if (row.pass) {
      grouped[value].passed += 1;
    }
  }

  const output = {};
  for (const [value, metrics] of Object.entries(grouped)) {
    output[value] = {
      passRate: toPercent(metrics.passed, metrics.total),
      passed: metrics.passed,
      total: metrics.total
    };
  }

  return output;
}

export function buildBreakdowns(rows) {
  return {
    byCategory: aggregate(rows, 'category'),
    byDifficulty: aggregate(rows, 'difficulty')
  };
}

export function buildGateDecision({ passRate, threshold }) {
  const passed = passRate >= threshold;
  return {
    passed,
    reason: passed
      ? `Golden gate meets threshold (${passRate}% >= ${threshold}%).`
      : `Golden gate below threshold (${passRate}% < ${threshold}%).`
  };
}

export function classifyAttemptOutcome({ attemptIndex, hadError, maxRetries }) {
  if (hadError && attemptIndex < maxRetries) {
    return 'transient-error';
  }

  if (hadError) {
    return 'hard-failure';
  }

  if (attemptIndex > 0) {
    return 'retry-success';
  }

  return 'success';
}
