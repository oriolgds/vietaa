export function evaluateCurve(functionName, x, frequency, phase, amplitude, offset) {
  const value = x * frequency + phase;
  switch (functionName) {
    case "sin": return Math.sin(value) * amplitude + offset;
    case "cos": return Math.cos(value) * amplitude + offset;
    case "tan": return Math.tan(value) * amplitude * 0.55 + offset;
    case "tanh": return Math.tanh(value) * amplitude + offset;
    case "arctan": return Math.atan(value) * amplitude + offset;
    case "reciprocal": return amplitude / (1 - (x * frequency) ** 2) + offset;
    case "square": return 0.065 * value ** 2 * amplitude - 0.6 + offset;
    case "cube": return 0.009 * value ** 3 * amplitude + offset;
    case "sqrt": return Math.sqrt(value) * amplitude + offset;
    case "log": return Math.log(value) * 0.75 * amplitude + offset;
    case "exp": return Math.exp(value * 0.55) * 0.13 * amplitude - 0.3 + offset;
    case "inverse": return amplitude / value + offset;
    case "bell": return amplitude / (1 + value ** 2) - 0.35 + offset;
    case "abs": return (Math.abs(value) - 2) * amplitude * 0.55 + offset;
    case "cbrt": return Math.cbrt(value) * amplitude * 0.85 + offset;
    case "asinh": return Math.asinh(value) * amplitude * 0.8 + offset;
    case "sigmoid": return 2 / (1 + Math.exp(-value)) - 1 + offset;
    case "cosh": return Math.cosh(value * 0.5) * 0.2 * amplitude - 0.4 + offset;
    default: return 0;
  }
}

export function generateReminderCurvePath(functionName, parameters, samples = 240) {
  const { frequency, phase, amplitude, offset } = parameters;
  const xMin = -4;
  const xMax = 4;
  const yLimit = 2.8;
  let pathData = "";
  let previousPoint = null;

  for (let i = 0; i <= samples; i++) {
    const x = xMin + (i / samples) * (xMax - xMin);
    const y = evaluateCurve(functionName, x, frequency, phase, amplitude, offset);
    if (!Number.isFinite(y) || Math.abs(y) > yLimit) {
      previousPoint = null;
      continue;
    }
    const point = {
      x: ((x - xMin) / (xMax - xMin)) * 360,
      y: 80 - y * 24,
    };
    const command = previousPoint && Math.abs(point.y - previousPoint.y) < 28 ? "L" : "M";
    pathData += `${command}${point.x.toFixed(2)} ${point.y.toFixed(2)} `;
    previousPoint = point;
  }
  return pathData.trim();
}
