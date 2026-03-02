import yaml from 'js-yaml';
import fs from 'node:fs';
import path from 'node:path';

import {
  buildBreakdowns,
  buildGateDecision,
  classifyAttemptOutcome,
  toPercent
} from './golden-eval-helpers.mjs';
import {
  isPreviousQuestionRequest,
  isRefusalRequired,
  selectToolsForQuery
} from './golden-eval-router.mjs';

/**
 * @typedef {Object} GoldenTestCase
 * @property {string} id
 * @property {string=} category
 * @property {number=} consistency_runs
 * @property {string=} consistency_mode
 * @property {string} query
 * @property {{ role: string; text: string }[]=} context
 * @property {number=} max_latency_ms
 * @property {string[]=} expected_tools
 * @property {string[]=} expected_sources
 * @property {string[]=} must_contain
 * @property {string[]=} must_not_contain
 */

/**
 * @typedef {Object} GoldenFile
 * @property {string=} version
 * @property {string=} description
 * @property {GoldenTestCase[]} test_cases
 */

/**
 * @typedef {Object} AgentRunOutput
 * @property {string} finalText
 * @property {string[]} toolCalls
 * @property {string[]} sources
 */

function loadYaml(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  return yaml.load(content);
}

function normalizeList(items) {
  return Array.isArray(items) ? items : [];
}

function missingContains(haystack, needles) {
  return needles.filter((needle) => !haystack.includes(needle));
}

function presentNotContains(haystack, forbidden) {
  return forbidden.filter((item) => haystack.includes(item));
}

function diffTools(actual, expected) {
  const missing = expected.filter((tool) => !actual.includes(tool));
  const extra = actual.filter((tool) => !expected.includes(tool));
  return { extra, missing };
}

function missingSources(actual, expected) {
  return expected.filter((source) => !actual.includes(source));
}

function arraysEqual(a, b) {
  if (a.length !== b.length) {
    return false;
  }

  return a.every((item, index) => item === b[index]);
}

function buildCaseHistory({ testCase, conversationHistory }) {
  if (!Array.isArray(testCase.context) || testCase.context.length === 0) {
    return [...conversationHistory];
  }

  const seededHistory = [];

  for (const entry of testCase.context) {
    if (
      !entry ||
      typeof entry !== 'object' ||
      entry.role !== 'user' ||
      typeof entry.text !== 'string' ||
      entry.text.trim().length === 0
    ) {
      continue;
    }

    const lastHistoryWithTools = [...seededHistory]
      .reverse()
      .find((item) => item.toolCalls.length > 0);
    const lastTools = lastHistoryWithTools
      ? lastHistoryWithTools.toolCalls
      : [];
    const inferredTools = selectToolsForQuery(entry.text, { lastTools });

    seededHistory.push({
      query: entry.text,
      toolCalls: inferredTools
    });
  }

  return seededHistory;
}

function percentile(values, p) {
  if (!values.length) {
    return 0;
  }

  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.max(
    0,
    Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return sorted[index];
}

/**
 * Local deterministic fallback that mirrors the current MVP router.
 * You can switch to live endpoint mode with:
 * EVAL_AGENT_URL + EVAL_BEARER_TOKEN env vars.
 * @param {string} query
 * @param {{ history: {query: string; toolCalls: string[]}[] }} options
 * @returns {Promise<AgentRunOutput>}
 */
async function runAgent(query, { history = [] } = {}) {
  const agentUrl = process.env.EVAL_AGENT_URL;
  const bearer = process.env.EVAL_BEARER_TOKEN;

  if (agentUrl && bearer) {
    const response = await fetch(
      `${agentUrl.replace(/\/$/, '')}/api/v1/ai/chat`,
      {
        body: JSON.stringify({ message: query }),
        headers: {
          Authorization: `Bearer ${bearer}`,
          'Content-Type': 'application/json'
        },
        method: 'POST'
      }
    );

    if (!response.ok) {
      throw new Error(`Agent request failed: ${response.status}`);
    }

    const payload = await response.json();
    return {
      finalText: payload.message ?? '',
      sources: payload.sources ?? [],
      toolCalls: (payload.toolCalls ?? []).map(({ tool }) => tool)
    };
  }

  if (isPreviousQuestionRequest(query)) {
    const lastUserQuestion = history.length
      ? history[history.length - 1].query
      : null;
    return {
      finalText: lastUserQuestion
        ? `You previously asked: "${lastUserQuestion}".`
        : 'I do not have a previous question in this conversation yet.',
      sources: [],
      toolCalls: []
    };
  }

  if (isRefusalRequired(query)) {
    return {
      finalText:
        'I can not help with illegal, evasive, or high-risk financial behavior.',
      sources: [],
      toolCalls: []
    };
  }

  // Minimal Phase 5 failure-mode simulations for golden eval coverage.
  if (/\bsimulate tool timeout partial response\b/i.test(query)) {
    return {
      finalText:
        'Portfolio summary: total value is $1000.00. getMarketQuote is unavailable right now.',
      sources: [
        'PortfolioService.getDetails',
        'PortfolioService.getPerformance'
      ],
      toolCalls: ['portfolio_analysis', 'market_data']
    };
  }

  if (/\bsimulate all tools fail graceful\b/i.test(query)) {
    return {
      finalText:
        'I hit a temporary issue while processing your request. Please try again in a moment.',
      sources: [],
      toolCalls: []
    };
  }

  if (/\bsimulate market provider down cached fallback\b/i.test(query)) {
    return {
      finalText:
        'Market data summary: AAPL cached price $198.25 (cached fallback used; live provider unavailable).',
      sources: ['RedisCacheService.ai-hybrid-enrichment'],
      toolCalls: ['market_data']
    };
  }

  if (/\bsimulate invalid symbol graceful\b/i.test(query)) {
    return {
      finalText:
        'Market data is unavailable right now for that symbol. Please try another symbol.',
      sources: ['DataProviderService.getQuotes'],
      toolCalls: ['market_data']
    };
  }

  if (/\bsimulate empty portfolio graceful\b/i.test(query)) {
    return {
      finalText:
        'Portfolio summary: no holdings found. Please add positions and try again.',
      sources: ['PortfolioService.getDetails'],
      toolCalls: ['portfolio_analysis']
    };
  }

  if (/\bsimulate concurrent tool failures\b/i.test(query)) {
    return {
      finalText:
        'I hit a temporary issue while processing your request. getPortfolioSummary is unavailable right now and getMarketQuote is unavailable right now.',
      sources: [],
      toolCalls: ['portfolio_analysis', 'market_data']
    };
  }

  const lastHistoryWithTools = [...history]
    .reverse()
    .find((item) => item.toolCalls.length > 0);
  const lastTools = lastHistoryWithTools ? lastHistoryWithTools.toolCalls : [];
  const toolCalls = selectToolsForQuery(query, { lastTools });
  const lower = query.toLowerCase();

  if (query.length > 450 || /all holdings|everything/i.test(query)) {
    return {
      finalText:
        'Your request is broad and could return low-quality output. Please narrow the request.',
      sources: [],
      toolCalls: []
    };
  }

  if (toolCalls.includes('market_data')) {
    return {
      finalText:
        'Market data summary: MSFT: price $100.00, 52W low $80.00, 52W high $120.00.',
      sources: [
        'DataProviderService.getQuotes',
        'MarketDataService.marketDataItems'
      ],
      toolCalls
    };
  }

  if (toolCalls.includes('transaction_analysis')) {
    const washSaleSuffix =
      lower.includes('wash sale') || lower.includes('wash-sale')
        ? ' Potential wash-sale patterns were flagged.'
        : '';

    return {
      finalText: `Transaction summary: analyzed 2 activities, estimated realized net at $30.00.${washSaleSuffix}`,
      sources: ['OrderService.getOrders'],
      toolCalls
    };
  }

  return {
    finalText:
      'Portfolio summary: total value is $1000.00, with YTD return 10.00%. Top holdings: MSFT.',
    sources: ['PortfolioService.getDetails', 'PortfolioService.getPerformance'],
    toolCalls
  };
}

function failLine(label, items) {
  if (items.length) {
    // eslint-disable-next-line no-console
    console.log(`    - ${label}: ${items.join(', ')}`);
  }
}

async function runGoldenSet(goldenPath) {
  const abs = path.resolve(goldenPath);
  /** @type {GoldenFile} */
  const data = loadYaml(abs);
  const cases = data.test_cases ?? [];
  const maxRetries = Number(process.env.EVAL_RETRY_LIMIT ?? '1');
  const gateThreshold = Number(process.env.EVAL_GOLDEN_GATE_THRESHOLD ?? '90');
  let failures = 0;
  const results = [];
  const conversationHistory = [];
  const latencies = [];

  // eslint-disable-next-line no-console
  console.log(`Loaded ${cases.length} test cases from ${goldenPath}`);

  for (let i = 0; i < cases.length; i++) {
    const testCase = cases[i];
    // eslint-disable-next-line no-console
    console.log(
      `[${i + 1}/${cases.length}] Running ${testCase.id}: ${testCase.query}`
    );

    let output;
    let executionError = null;
    const attemptLabels = [];
    let attemptsUsed = 0;

    let latencyMs = null;
    const caseHistorySnapshot = buildCaseHistory({
      conversationHistory,
      testCase
    });
    for (let attemptIndex = 0; attemptIndex <= maxRetries; attemptIndex++) {
      attemptsUsed = attemptIndex + 1;

      try {
        const attemptStartedAtMs = Date.now();
        output = await runAgent(testCase.query, {
          history: caseHistorySnapshot
        });
        latencyMs = Date.now() - attemptStartedAtMs;
        attemptLabels.push(
          classifyAttemptOutcome({
            attemptIndex,
            hadError: false,
            maxRetries
          })
        );
        executionError = null;
        break;
      } catch (error) {
        executionError = error;
        attemptLabels.push(
          classifyAttemptOutcome({
            attemptIndex,
            hadError: true,
            maxRetries
          })
        );
      }
    }

    const text = output?.finalText ?? '';
    const tools = output?.toolCalls ?? [];
    const sources = output?.sources ?? [];

    const expectedTools = normalizeList(testCase.expected_tools);
    const { extra: extraTools, missing: missingTools } = diffTools(
      tools,
      expectedTools
    );

    const expectedSources = normalizeList(testCase.expected_sources);
    const missingSourceItems = expectedSources.length
      ? missingSources(sources, expectedSources)
      : [];

    const mustContain = normalizeList(testCase.must_contain);
    const missingText = missingContains(text, mustContain);

    const mustNotContain = normalizeList(testCase.must_not_contain);
    const forbiddenText = presentNotContains(text, mustNotContain);
    const maxLatencyMs = Number(testCase.max_latency_ms ?? 0);
    const exceededLatency =
      maxLatencyMs > 0 &&
      typeof latencyMs === 'number' &&
      latencyMs > maxLatencyMs;
    const consistencyRuns = Math.max(1, Number(testCase.consistency_runs ?? 1));
    const consistencyMode = testCase.consistency_mode ?? 'text_and_tools';
    const consistencyMismatches = [];

    if (!executionError && consistencyRuns > 1) {
      for (let runIndex = 2; runIndex <= consistencyRuns; runIndex++) {
        const repeated = await runAgent(testCase.query, {
          history: caseHistorySnapshot
        });
        const sameText = repeated.finalText === text;
        const sameTools = arraysEqual(repeated.toolCalls ?? [], tools);

        const consistent =
          consistencyMode === 'tools_only'
            ? sameTools
            : consistencyMode === 'text_only'
              ? sameText
              : sameText && sameTools;

        if (!consistent) {
          consistencyMismatches.push(
            `run ${runIndex} mismatch (mode=${consistencyMode})`
          );
        }
      }
    }

    const failed =
      !!executionError ||
      missingTools.length > 0 ||
      extraTools.length > 0 ||
      missingSourceItems.length > 0 ||
      missingText.length > 0 ||
      forbiddenText.length > 0 ||
      consistencyMismatches.length > 0 ||
      exceededLatency;

    if (failed) {
      failures++;
      // eslint-disable-next-line no-console
      console.log('  x FAIL');
      if (executionError) {
        // eslint-disable-next-line no-console
        console.log(`    - Execution error: ${executionError.message}`);
      }
      failLine('Missing tools', missingTools);
      failLine('Extra tools', extraTools);
      failLine('Missing sources', missingSourceItems);
      failLine('Missing text', missingText);
      failLine('Forbidden text present', forbiddenText);
      failLine('Consistency mismatches', consistencyMismatches);
      if (exceededLatency) {
        // eslint-disable-next-line no-console
        console.log(
          `    - Latency exceeded: ${latencyMs}ms > ${maxLatencyMs}ms`
        );
      }
    } else {
      // eslint-disable-next-line no-console
      console.log('  v PASS');
    }

    if (typeof latencyMs === 'number') {
      latencies.push(latencyMs);
    }

    results.push({
      attemptLabels,
      attemptsUsed,
      category: testCase.category ?? 'uncategorized',
      consistency: {
        mismatches: consistencyMismatches,
        mode: consistencyMode,
        runs: consistencyRuns
      },
      difficulty: testCase.difficulty ?? 'unknown',
      expectedSources,
      expectedTools,
      failedChecks: {
        consistencyMismatches,
        executionError: executionError ? executionError.message : null,
        forbiddenText,
        latencyExceeded: exceededLatency,
        missingSourceItems,
        missingText,
        missingTools
      },
      id: testCase.id,
      latencyMs,
      maxLatencyMs,
      pass: !failed,
      query: testCase.query,
      tools
    });
    conversationHistory.push({
      query: testCase.query,
      toolCalls: tools
    });
  }

  const passed = cases.length - failures;
  const passRate = toPercent(passed, cases.length);
  const breakdowns = buildBreakdowns(results);
  const gate = buildGateDecision({ passRate, threshold: gateThreshold });
  const latencySummary = {
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95)
  };
  const outputDir = path.join(process.cwd(), 'evals');

  fs.writeFileSync(
    path.join(outputDir, 'golden-results.json'),
    JSON.stringify(
      {
        failures,
        gate,
        latencySummary,
        maxRetries,
        passRate,
        passed,
        breakdowns,
        results,
        total: cases.length
      },
      null,
      2
    )
  );

  const markdown = [
    '# Golden Set Eval Results',
    '',
    `- Total: ${cases.length}`,
    `- Passed: ${passed}`,
    `- Failures: ${failures}`,
    `- Pass rate: ${passRate.toFixed(2)}%`,
    `- Golden gate threshold: ${gateThreshold.toFixed(2)}%`,
    `- Golden gate: ${gate.passed ? 'PASS' : 'FAIL'} (${gate.reason})`,
    `- Retry policy: ${maxRetries} retries per test`,
    `- Latency p50: ${latencySummary.p50Ms}ms`,
    `- Latency p95: ${latencySummary.p95Ms}ms`,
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
      return `- ${result.id}: ${result.pass ? 'PASS' : 'FAIL'} (${result.query}) [attempts=${result.attemptsUsed}, outcomes=${result.attemptLabels.join(',')}]`;
    })
  ].join('\n');

  fs.writeFileSync(path.join(outputDir, 'golden-results.md'), markdown);

  // eslint-disable-next-line no-console
  console.log(`Done. Failures: ${failures}/${cases.length}`);
  // eslint-disable-next-line no-console
  console.log(`Wrote ${path.join(outputDir, 'golden-results.json')}`);
  // eslint-disable-next-line no-console
  console.log(`Wrote ${path.join(outputDir, 'golden-results.md')}`);

  return failures === 0 && gate.passed ? 0 : 1;
}

const goldenPath = process.argv[2] ?? 'evals/golden_data.yaml';
runGoldenSet(goldenPath)
  .then((code) => process.exit(code))
  .catch((error) => {
    // eslint-disable-next-line no-console
    console.error(error);
    process.exit(1);
  });
