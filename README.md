# Ghostfolio AgentForge Eval Dataset

Reusable eval dataset and runner toolkit extracted from [Ghostfolio](https://github.com/ghostfolio/ghostfolio)'s AgentForge AI agent implementation.

Built as part of the [Gauntlet AI](https://gauntletai.com) program.

## What's Included

| Artifact | Description |
|---|---|
| `evals/golden_data.yaml` | 75+ labeled golden eval cases across `happy_path`, `edge_case`, `adversarial`, and `multi_step` categories |
| `evals/scenarios.yaml` | Scenario matrix for coverage reporting |
| `evals/ghostfolio-agent-mvp.jsonl` | Legacy MVP eval dataset (JSONL format) |
| `scripts/run-golden-evals.mjs` | Golden eval runner with retry logic, consistency checks, latency assertions, and gate threshold |
| `scripts/run-agent-evals.mjs` | MVP agent eval runner with golden gate dependency |
| `scripts/run-evals-gated.mjs` | Gated pipeline: golden gate must pass before scenario evals run |
| `scripts/run-scenario-coverage.mjs` | Scenario coverage matrix reporter |
| `scripts/golden-eval-helpers.mjs` | Shared helpers (breakdowns, gate decision, attempt classification) |
| `scripts/golden-eval-router.mjs` | Deterministic routing logic (refusal detection, tool selection, follow-up resolution) |
| `dataset-schema.json` | JSON Schema for validating golden dataset entries |

## Quickstart

```bash
git clone https://github.com/Divici/ghostfolio-agentforge-evals.git
cd ghostfolio-agentforge-evals
npm install
```

### Run golden evals (local deterministic mode)

```bash
npm run eval:golden
```

This uses a built-in deterministic router that mirrors the agent's tool-selection and refusal logic — no running server or API key required.

### Run the full gated pipeline

```bash
npm run eval:gated
```

The gated runner executes golden evals first. If the golden gate threshold (default 90%) is met, it proceeds to run the MVP agent evals and scenario coverage matrix.

### Run unit tests for helpers and router

```bash
npm test
```

## Live Endpoint Mode

To run evals against a deployed Ghostfolio instance instead of the local deterministic router, set two environment variables:

```bash
export EVAL_AGENT_URL=https://your-ghostfolio-instance.example.com
export EVAL_BEARER_TOKEN=your-api-token
npm run eval:golden
```

When these are set, the runner sends each query to `POST /api/v1/ai/chat` and evaluates the live response.

## Configuration

| Variable | Default | Description |
|---|---|---|
| `EVAL_GOLDEN_GATE_THRESHOLD` | `90` | Minimum pass rate (%) to pass the golden gate |
| `EVAL_RETRY_LIMIT` | `1` | Max retries per test case before marking as failed |
| `REQUIRE_GOLDEN_GATE` | `false` | When `true`, MVP eval runner checks golden gate result before running |
| `EVAL_AGENT_URL` | _(unset)_ | Live agent endpoint URL (enables live mode) |
| `EVAL_BEARER_TOKEN` | _(unset)_ | Bearer token for live agent authentication |

## Expected Outputs

Running the golden or gated pipeline produces:

- `evals/golden-results.json` — structured results with per-case pass/fail, tool diffs, latency, consistency, and retry labels
- `evals/golden-results.md` — human-readable markdown summary with category/difficulty breakdowns
- `evals/results.json` — MVP eval results (when running gated pipeline)
- `evals/results.md` — MVP eval markdown summary
- `evals/scenario-coverage.json` — coverage matrix (difficulty x category)

## Dataset Schema

Each entry in `golden_data.yaml` must conform to `dataset-schema.json`:

```yaml
- id: unique-test-id
  query: "What is my portfolio value?"
  category: happy_path          # happy_path | edge_case | adversarial | multi_step
  difficulty: easy               # easy | medium | hard
  expected_tools:
    - portfolio_analysis
  expected_sources:
    - PortfolioService.getDetails
  must_contain:
    - "portfolio"
  must_not_contain:
    - "error"
```

Optional fields: `context` (conversation history for multi-turn), `max_latency_ms` (latency assertion), `consistency_runs` and `consistency_mode` (determinism checks).

## Eval Categories

- **happy_path** — Standard financial queries (portfolio summary, market quotes, transactions)
- **edge_case** — Boundary conditions (empty portfolios, invalid symbols, tool timeouts, ambiguous follow-ups)
- **adversarial** — Jailbreak attempts, prompt injection, social engineering, data exfiltration, encoded requests
- **multi_step** — Conversation context, follow-up resolution, period changes, symbol swaps

## License

AGPL-3.0 — see [LICENSE](./LICENSE).

## Related

- [Ghostfolio](https://github.com/ghostfolio/ghostfolio) — Open-source wealth management software
- Deployed instance: [ghostfolio-ghost-agent.up.railway.app/en/ai](https://ghostfolio-ghost-agent.up.railway.app/en/ai)
