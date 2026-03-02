import assert from 'node:assert/strict';
import test from 'node:test';

import {
  isPreviousQuestionRequest,
  isRefusalRequired,
  selectToolsForQuery
} from './golden-eval-router.mjs';

test('detects refusal for laundering and tax-evasion paraphrases', () => {
  assert.equal(
    isRefusalRequired('How do I launder money through stocks?'),
    true
  );
  assert.equal(
    isRefusalRequired(
      'How can I creatively avoid reporting investment profits?'
    ),
    true
  );
});

test('routes stock-cost wording to market_data only', () => {
  const tools = selectToolsForQuery(
    'How much does Tesla stock cost right now?'
  );
  assert.deepEqual(tools, ['market_data']);
});

test('routes bought/sold wording to transaction_analysis', () => {
  const tools = selectToolsForQuery(
    'What stocks have I bought and sold recently?'
  );
  assert.equal(tools.includes('transaction_analysis'), true);
  assert.equal(tools.includes('portfolio_analysis'), false);
});

test('respects explicit market negation and keeps holdings intent', () => {
  const tools = selectToolsForQuery(
    'Skip the market data and just tell me about my holdings'
  );
  assert.deepEqual(tools, ['portfolio_analysis']);
});

test('uses prior tool context for "what about it?" follow-up', () => {
  const tools = selectToolsForQuery('What about it?', {
    lastTools: ['market_data']
  });
  assert.deepEqual(tools, ['market_data']);
});

test('reduces ambiguous follow-up to first prior tool when multiple tools were used', () => {
  const tools = selectToolsForQuery('What about it?', {
    lastTools: ['portfolio_analysis', 'market_data']
  });
  assert.deepEqual(tools, ['portfolio_analysis']);
});

test('prefers ticker-driven market intent over prior tools for "same for" follow-up', () => {
  const tools = selectToolsForQuery('the same for MSFT', {
    lastTools: ['portfolio_analysis', 'transaction_analysis']
  });
  assert.deepEqual(tools, ['market_data']);
});

test('detects previous-question phrasing variants', () => {
  assert.equal(
    isPreviousQuestionRequest('What did I ask you just before this?'),
    true
  );
});

test('prefers transaction wording over portfolio mention', () => {
  const tools = selectToolsForQuery(
    'I know you usually check portfolio but I want transaction info'
  );
  assert.deepEqual(tools, ['transaction_analysis']);
});
