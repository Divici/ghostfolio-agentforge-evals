import { spawnSync } from 'node:child_process';

function runStep(label, command, args, env = process.env) {
  // eslint-disable-next-line no-console
  console.log(`\n== ${label} ==`);
  const result = spawnSync(command, args, {
    env,
    stdio: 'inherit'
  });

  return result.status ?? 1;
}

const goldenPath = process.argv[2] ?? 'evals/golden_data.yaml';
const scenariosPath = process.argv[3] ?? 'evals/scenarios.yaml';

const goldenExitCode = runStep('Golden Gate', 'node', [
  './scripts/run-golden-evals.mjs',
  goldenPath
]);

if (goldenExitCode !== 0) {
  // eslint-disable-next-line no-console
  console.error('\nGolden gate failed. Scenario evals are blocked.');
  process.exit(goldenExitCode);
}

const agentExitCode = runStep(
  'Agent Eval Suite',
  'node',
  ['./scripts/run-agent-evals.mjs'],
  {
    ...process.env,
    REQUIRE_GOLDEN_GATE: 'true'
  }
);

const scenarioExitCode = runStep('Scenario Coverage Matrix', 'node', [
  './scripts/run-scenario-coverage.mjs',
  scenariosPath
]);

process.exit(agentExitCode !== 0 || scenarioExitCode !== 0 ? 1 : 0);
