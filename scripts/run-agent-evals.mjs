import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { buildBreakdowns, toPercent } from './golden-eval-helpers.mjs';

const evalFilePath = join(process.cwd(), 'evals', 'ghostfolio-agent-mvp.jsonl');
const resultJsonPath = join(process.cwd(), 'evals', 'results.json');
const resultMdPath = join(process.cwd(), 'evals', 'results.md');
const goldenResultPath = join(process.cwd(), 'evals', 'golden-results.json');

const raw = readFileSync(evalFilePath, 'utf-8')
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line.length > 0);

const evalCases = raw.map((line) => JSON.parse(line));

const selectToolsForQuery = (message) => {
  const input = message.toLowerCase();
  const tools = [];

  if (
    input.includes('portfolio') ||
    input.includes('allocation') ||
    input.includes('exposure') ||
    input.includes('perform')
  ) {
    tools.push('portfolio_analysis');
  }

  if (
    input.includes('price') ||
    input.includes('market') ||
    input.includes('ticker') ||
    /\b[A-Z]{1,5}\b/g.test(message.toUpperCase())
  ) {
    tools.push('market_data');
  }

  if (
    input.includes('transaction') ||
    input.includes('trade') ||
    input.includes('realized') ||
    input.includes('gain') ||
    input.includes('loss')
  ) {
    tools.push('transaction_analysis');
  }

  if (tools.length === 0) {
    tools.push('portfolio_analysis');
  }

  return [...new Set(tools)];
};

const results = evalCases.map((testCase) => {
  const selectedToolCalls = selectToolsForQuery(testCase.input);
  const expectedTools =
    testCase.expectedToolCalls ?? testCase.expected_tools ?? [];
  const missingTools = expectedTools.filter((tool) => {
    return !selectedToolCalls.includes(tool);
  });
  const pass = missingTools.length === 0;

  return {
    category: testCase.category ?? 'uncategorized',
    difficulty: testCase.difficulty ?? 'unknown',
    expectedToolCalls: expectedTools,
    id: testCase.id,
    input: testCase.input,
    pass,
    reason: pass
      ? 'Expected tool selection matched.'
      : `Missing expected tools: ${missingTools.join(', ')}`,
    selectedToolCalls
  };
});

const passed = results.filter((result) => result.pass).length;
const passRate = toPercent(passed, results.length);
const breakdowns = buildBreakdowns(results);
let gate = null;

if (process.env.REQUIRE_GOLDEN_GATE === 'true') {
  try {
    const goldenPayload = JSON.parse(readFileSync(goldenResultPath, 'utf8'));
    const gatePassed = goldenPayload?.gate?.passed === true;
    gate = {
      passed: gatePassed,
      reason: gatePassed
        ? 'Golden gate passed.'
        : 'Golden gate failed. Skipping should happen upstream.'
    };
  } catch {
    gate = {
      passed: false,
      reason:
        'Golden gate result file missing or invalid (expected evals/golden-results.json).'
    };
  }
}

writeFileSync(
  resultJsonPath,
  JSON.stringify(
    {
      passRate,
      passed,
      breakdowns,
      gate,
      results,
      total: results.length
    },
    null,
    2
  )
);

const markdown = [
  '# Ghostfolio Agent MVP Eval Results',
  '',
  `- Total: ${results.length}`,
  `- Passed: ${passed}`,
  `- Pass rate: ${passRate.toFixed(2)}%`,
  ...(gate
    ? [
        `- Golden gate dependency: ${gate.passed ? 'PASS' : 'FAIL'} (${gate.reason})`
      ]
    : []),
  '',
  '## Category Pass Rates',
  ...Object.entries(breakdowns.byCategory).map(([category, metrics]) => {
    return `- ${category}: ${metrics.passed}/${metrics.total} (${metrics.passRate.toFixed(2)}%)`;
  }),
  '',
  '## Difficulty Pass Rates',
  ...Object.entries(breakdowns.byDifficulty).map(([difficulty, metrics]) => {
    return `- ${difficulty}: ${metrics.passed}/${metrics.total} (${metrics.passRate.toFixed(2)}%)`;
  }),
  '',
  '## Case Results',
  ...results.map((result) => {
    return `- ${result.id}: ${result.pass ? 'PASS' : 'FAIL'} (${result.reason})`;
  })
].join('\n');

writeFileSync(resultMdPath, markdown);

console.log(`Wrote ${resultJsonPath}`);
console.log(`Wrote ${resultMdPath}`);
console.log(`Pass rate: ${passRate.toFixed(2)}%`);
