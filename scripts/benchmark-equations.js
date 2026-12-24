import { generateEquation } from "../www/js/equation-generator.js";

const settings = {
  level: "medium",
  includeZero: true,
  includeDouble: true,
  includeDiffSquares: true,
};

function measure(label, iterations) {
  const recentPairs = [];
  const started = process.hrtime.bigint();
  for (let i = 0; i < iterations; i++) {
    const equation = generateEquation(settings, recentPairs);
    const pairKey = `${equation.r1},${equation.r2}`;
    if (!recentPairs.includes(pairKey)) recentPairs.push(pairKey);
    if (recentPairs.length > 20) recentPairs.shift();
  }
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  const perOperationUs = elapsedMs * 1000 / iterations;
  console.log(`${label}: ${elapsedMs.toFixed(2)} ms total, ${perOperationUs.toFixed(3)} us/op`);
}

measure("medium equation generation", 10000);
