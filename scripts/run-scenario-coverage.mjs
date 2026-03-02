import yaml from 'js-yaml';
import fs from 'node:fs';

function loadYaml(filePath) {
  return yaml.load(fs.readFileSync(filePath, 'utf8'));
}

function printCoverage(filePath) {
  const data = loadYaml(filePath);
  const root = data?.scenarios ?? {};
  const rows = {};

  for (const category of Object.keys(root)) {
    const subgroups = root[category] ?? {};
    for (const subgroup of Object.keys(subgroups)) {
      const scenarios = subgroups[subgroup] ?? [];
      for (const scenario of scenarios) {
        const difficulty = scenario.difficulty ?? 'unknown';
        if (!rows[difficulty]) {
          rows[difficulty] = {};
        }

        rows[difficulty][category] = (rows[difficulty][category] ?? 0) + 1;
      }
    }
  }

  const difficulties = Object.keys(rows);
  const categories = [
    ...new Set(
      difficulties.flatMap((difficulty) => Object.keys(rows[difficulty]))
    )
  ];

  // eslint-disable-next-line no-console
  console.log('Coverage counts (difficulty x category)');
  // eslint-disable-next-line no-console
  console.log(['difficulty', ...categories].join('\t'));

  for (const difficulty of difficulties) {
    const line = [
      difficulty,
      ...categories.map((category) => String(rows[difficulty][category] ?? 0))
    ];
    // eslint-disable-next-line no-console
    console.log(line.join('\t'));
  }

  const summary = {
    categories,
    difficulties,
    rows
  };

  fs.writeFileSync(
    'evals/scenario-coverage.json',
    JSON.stringify(summary, null, 2)
  );
}

const scenariosPath = process.argv[2] ?? 'evals/scenarios.yaml';
printCoverage(scenariosPath);
