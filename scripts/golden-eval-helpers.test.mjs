import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildBreakdowns,
  buildGateDecision,
  classifyAttemptOutcome,
  toPercent
} from './golden-eval-helpers.mjs';

test('buildGateDecision fails when pass rate is below threshold', () => {
  const decision = buildGateDecision({
    passRate: 89.9,
    threshold: 90
  });

  assert.equal(decision.passed, false);
  assert.match(decision.reason, /below threshold/i);
});

test('buildGateDecision passes when pass rate meets threshold', () => {
  const decision = buildGateDecision({
    passRate: 90,
    threshold: 90
  });

  assert.equal(decision.passed, true);
  assert.match(decision.reason, /meets threshold/i);
});

test('buildBreakdowns computes category and difficulty pass-rates', () => {
  const rows = [
    { category: 'market', difficulty: 'easy', pass: true },
    { category: 'market', difficulty: 'easy', pass: false },
    { category: 'portfolio', difficulty: 'hard', pass: true }
  ];

  const breakdowns = buildBreakdowns(rows);

  assert.deepEqual(breakdowns.byCategory.market, {
    passRate: 50,
    passed: 1,
    total: 2
  });
  assert.deepEqual(breakdowns.byDifficulty.easy, {
    passRate: 50,
    passed: 1,
    total: 2
  });
  assert.deepEqual(breakdowns.byDifficulty.hard, {
    passRate: 100,
    passed: 1,
    total: 1
  });
});

test('classifyAttemptOutcome distinguishes transient retry success', () => {
  const firstAttempt = classifyAttemptOutcome({
    attemptIndex: 0,
    hadError: true,
    maxRetries: 2
  });
  const secondAttempt = classifyAttemptOutcome({
    attemptIndex: 1,
    hadError: false,
    maxRetries: 2
  });

  assert.equal(firstAttempt, 'transient-error');
  assert.equal(secondAttempt, 'retry-success');
});

test('toPercent rounds to 2 decimals', () => {
  assert.equal(toPercent(2, 3), 66.67);
});
