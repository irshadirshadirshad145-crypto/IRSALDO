import { advanceDateLabel } from '../data/datasets';
import {
  DatasetDefinition,
  DecompositionPoint,
  EvaluationMetrics,
  ForecastPoint,
  ModelHyperparams,
  ModelId,
  ModelRunResult,
  ProcessedPoint,
} from '../types/analytics';

export const DEFAULT_MODEL_HYPERPARAMS: ModelHyperparams = {
  polyDegree: 2,
  ridgeLambda: 0.001,
  seasonalPeriod: 12,
  autoTuneSmoothing: true,
  alpha: 0.35,
  beta: 0.12,
  gamma: 0.25,
  confidenceLevel: 95,
};

export interface ModelCatalogItem {
  id: ModelId;
  name: string;
  shortName: string;
  family: 'Regression' | 'Time-Series';
  summary: string;
  strengths: string;
}

export const MODEL_CATALOG: ModelCatalogItem[] = [
  {
    id: 'linear',
    name: 'Linear Regression (OLS)',
    shortName: 'Linear OLS',
    family: 'Regression',
    summary: 'Fits a straight trend line minimizing squared error across historical periods.',
    strengths: 'Transparent baseline for steady linear drift and long-term rate of change.',
  },
  {
    id: 'polynomial',
    name: 'Polynomial Regression (Ridge)',
    shortName: 'Polynomial',
    family: 'Regression',
    summary: 'Models curved acceleration or deceleration with L2 regularization against overfitting.',
    strengths: 'Captures nonlinear growth curves (S-curve ramps, saturation, compounding).',
  },
  {
    id: 'holt',
    name: "Holt's Exponential Smoothing",
    shortName: "Holt's Trend",
    family: 'Time-Series',
    summary: 'Adaptive level and slope weighting recent observations more heavily than distant past.',
    strengths: 'Responds quickly when trend velocity shifts over time without seasonality.',
  },
  {
    id: 'holt_winters',
    name: 'Holt-Winters Triple Smoothing',
    shortName: 'Holt-Winters',
    family: 'Time-Series',
    summary: 'Jointly tracks level, trend, and repeating additive seasonal cycles across each period.',
    strengths: 'Best suited for recurring calendar peaks (Q4 retail, seasonal load, monthly cycles).',
  },
  {
    id: 'seasonal_decomp',
    name: 'Seasonal Trend Decomposition',
    shortName: 'Seasonal STL',
    family: 'Time-Series',
    summary: 'Separates series into moving-average trend and stable seasonal indices, then projects both.',
    strengths: 'High interpretability—inspect exact seasonal lift per period alongside core trend.',
  },
];

// Gaussian elimination with partial pivoting for Ax = b
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let maxRow = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(M[row][col]) > Math.abs(M[maxRow][col])) {
        maxRow = row;
      }
    }
    [M[col], M[maxRow]] = [M[maxRow], M[col]];

    const pivot = Math.abs(M[col][col]) < 1e-12 ? 1e-12 : M[col][col];
    for (let row = col + 1; row < n; row++) {
      const factor = M[row][col] / pivot;
      for (let j = col; j <= n; j++) {
        M[row][j] -= factor * M[col][j];
      }
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * x[j];
    }
    const diag = Math.abs(M[i][i]) < 1e-12 ? 1e-12 : M[i][i];
    x[i] = sum / diag;
  }
  return x;
}

function computeEvaluationMetrics(
  trainActual: number[],
  trainPred: number[],
  testActual: number[],
  testPred: number[]
): EvaluationMetrics {
  const evalPairs = (actuals: number[], preds: number[]) => {
    const n = actuals.length;
    if (n === 0) {
      return { rmse: 0, mae: 0, mape: 0, r2: 0, bias: 0, residualStd: 0, dw: 2 };
    }
    const residuals = actuals.map((a, i) => a - preds[i]);
    const sse = residuals.reduce((acc, r) => acc + r * r, 0);
    const sae = residuals.reduce((acc, r) => acc + Math.abs(r), 0);
    const meanActual = actuals.reduce((acc, v) => acc + v, 0) / n;
    const sst = actuals.reduce((acc, v) => acc + (v - meanActual) ** 2, 0);

    let apeSum = 0;
    let apeCount = 0;
    for (let i = 0; i < n; i++) {
      if (Math.abs(actuals[i]) > 1e-6) {
        apeSum += Math.abs(residuals[i] / actuals[i]);
        apeCount += 1;
      }
    }

    const bias = residuals.reduce((acc, r) => acc + r, 0) / n;
    const resVar = residuals.reduce((acc, r) => acc + (r - bias) ** 2, 0) / Math.max(1, n - 1);

    let diffSq = 0;
    for (let i = 1; i < residuals.length; i++) {
      diffSq += (residuals[i] - residuals[i - 1]) ** 2;
    }
    const dw = sse > 1e-9 ? diffSq / sse : 2;

    return {
      rmse: Math.sqrt(sse / n),
      mae: sae / n,
      mape: apeCount > 0 ? (apeSum / apeCount) * 100 : 0,
      r2: sst > 1e-9 ? 1 - sse / sst : 0,
      bias,
      residualStd: Math.sqrt(resVar),
      dw,
    };
  };

  const trainEval = evalPairs(trainActual, trainPred);
  const testEval = testActual.length > 0 ? evalPairs(testActual, testPred) : trainEval;

  return {
    rmse: Number(testEval.rmse.toFixed(2)),
    mae: Number(testEval.mae.toFixed(2)),
    mape: Number(testEval.mape.toFixed(2)),
    r2: Number(testEval.r2.toFixed(4)),
    bias: Number(testEval.bias.toFixed(2)),
    residualStd: Number(testEval.residualStd.toFixed(2)),
    durbinWatson: Number(testEval.dw.toFixed(2)),
    trainRmse: Number(trainEval.rmse.toFixed(2)),
    trainR2: Number(trainEval.r2.toFixed(4)),
  };
}

interface RawFitOutput {
  fittedTrain: number[];
  predictedFuture: (steps: number) => number[];
  equationSummary: string;
  fittedParams: Record<string, string | number>;
}

function fitLinearOLS(train: number[]): RawFitOutput {
  const n = train.length;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += train[i];
    sumXY += i * train[i];
    sumXX += i * i;
  }
  const denom = Math.max(n * sumXX - sumX * sumX, 1e-9);
  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;

  const fittedTrain = train.map((_, i) => intercept + slope * i);
  const predictedFuture = (steps: number) => {
    const out: number[] = [];
    for (let h = 0; h < steps; h++) {
      out.push(intercept + slope * (n + h));
    }
    return out;
  };

  const sign = slope >= 0 ? '+' : '−';
  return {
    fittedTrain,
    predictedFuture,
    equationSummary: `ŷ(t) = ${intercept.toFixed(2)} ${sign} ${Math.abs(slope).toFixed(3)}·t`,
    fittedParams: {
      Intercept: Number(intercept.toFixed(3)),
      Slope: `${slope >= 0 ? '+' : ''}${slope.toFixed(3)} / period`,
    },
  };
}

function fitPolynomialRidge(
  train: number[],
  degree: 2 | 3,
  ridgeLambda: number
): RawFitOutput {
  const n = train.length;
  const p = degree + 1;
  const scale = Math.max(n - 1, 1);

  // Build X^T X + lambda * I (do not penalize intercept)
  const XtX = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const Xty = new Array<number>(p).fill(0);

  for (let i = 0; i < n; i++) {
    const u = i / scale;
    const powers: number[] = [1];
    for (let d = 1; d < p; d++) {
      powers.push(powers[d - 1] * u);
    }
    for (let r = 0; r < p; r++) {
      Xty[r] += powers[r] * train[i];
      for (let c = 0; c < p; c++) {
        XtX[r][c] += powers[r] * powers[c];
      }
    }
  }

  for (let d = 1; d < p; d++) {
    XtX[d][d] += ridgeLambda * n;
  }

  const coeffs = solveLinearSystem(XtX, Xty);

  const evalAt = (t: number) => {
    const u = t / scale;
    let total = 0;
    let uPow = 1;
    for (let d = 0; d < p; d++) {
      total += coeffs[d] * uPow;
      uPow *= u;
    }
    return total;
  };

  const fittedTrain = train.map((_, i) => evalAt(i));
  const predictedFuture = (steps: number) => {
    const out: number[] = [];
    for (let h = 0; h < steps; h++) {
      out.push(evalAt(n + h));
    }
    return out;
  };

  const terms = coeffs.map((c, idx) => {
    const abs = Math.abs(c).toFixed(2);
    if (idx === 0) return `${c.toFixed(2)}`;
    const sign = c >= 0 ? '+' : '−';
    const powerStr = idx === 1 ? 'u' : `u^${idx}`;
    return `${sign} ${abs}·${powerStr}`;
  });

  const fittedParams: Record<string, string | number> = {
    Degree: degree,
    'Ridge λ': ridgeLambda,
    'β₀ (Base)': Number(coeffs[0].toFixed(2)),
    'β₁ (Linear)': Number(coeffs[1].toFixed(2)),
    'β₂ (Curvature)': Number(coeffs[2].toFixed(2)),
  };
  if (degree === 3) {
    fittedParams['β₃ (Cubic)'] = Number(coeffs[3].toFixed(2));
  }

  return {
    fittedTrain,
    predictedFuture,
    equationSummary: `ŷ(u) = ${terms.join(' ')}  (u = t/${scale})`,
    fittedParams,
  };
}

function runHoltWithParams(train: number[], alpha: number, beta: number) {
  const n = train.length;
  let level = train[0];
  let trend = n >= 2 ? train[1] - train[0] : 0;
  const fitted: number[] = [train[0]];
  let sse = 0;

  for (let t = 1; t < n; t++) {
    const pred = level + trend;
    fitted.push(pred);
    const err = train[t] - pred;
    sse += err * err;

    const prevLevel = level;
    level = alpha * train[t] + (1 - alpha) * (level + trend);
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
  }

  return { fitted, level, trend, sse };
}

function fitHoltLinear(
  train: number[],
  autoTune: boolean,
  alphaInit: number,
  betaInit: number
): RawFitOutput {
  let bestAlpha = alphaInit;
  let bestBeta = betaInit;
  let bestRun = runHoltWithParams(train, bestAlpha, bestBeta);

  if (autoTune && train.length >= 6) {
    const alphas = [0.1, 0.2, 0.35, 0.5, 0.65, 0.8];
    const betas = [0.02, 0.08, 0.15, 0.25, 0.4];
    for (const a of alphas) {
      for (const b of betas) {
        const res = runHoltWithParams(train, a, b);
        if (res.sse < bestRun.sse) {
          bestRun = res;
          bestAlpha = a;
          bestBeta = b;
        }
      }
    }
  }

  const predictedFuture = (steps: number) => {
    const out: number[] = [];
    for (let h = 1; h <= steps; h++) {
      out.push(bestRun.level + h * bestRun.trend);
    }
    return out;
  };

  return {
    fittedTrain: bestRun.fitted,
    predictedFuture,
    equationSummary: `ℓₜ = ${bestAlpha.toFixed(2)}·yₜ + ${(1 - bestAlpha).toFixed(2)}·(ℓₜ₋₁ + bₜ₋₁)`,
    fittedParams: {
      'α (Level)': Number(bestAlpha.toFixed(2)),
      'β (Trend)': Number(bestBeta.toFixed(2)),
      'Final Level': Number(bestRun.level.toFixed(2)),
      'Final Slope': `${bestRun.trend >= 0 ? '+' : ''}${bestRun.trend.toFixed(2)} / period`,
    },
  };
}

function runHoltWintersAdditive(
  train: number[],
  m: number,
  alpha: number,
  beta: number,
  gamma: number
) {
  const n = train.length;
  // Initialize level as mean of first full season
  const firstSeason = train.slice(0, m);
  let level = firstSeason.reduce((a, b) => a + b, 0) / m;

  // Initialize trend from difference between first two seasons
  let trend = 0;
  if (n >= 2 * m) {
    let slopeSum = 0;
    for (let i = 0; i < m; i++) {
      slopeSum += (train[m + i] - train[i]) / m;
    }
    trend = slopeSum / m;
  } else {
    trend = (train[n - 1] - train[0]) / Math.max(n - 1, 1);
  }

  // Initialize seasonal components
  const seasonals = new Array<number>(m).fill(0);
  for (let i = 0; i < m; i++) {
    seasonals[i] = train[i] - level;
  }

  const fitted: number[] = [];
  let sse = 0;

  for (let t = 0; t < n; t++) {
    const sIdx = t % m;
    const pred = level + trend + seasonals[sIdx];
    fitted.push(pred);
    const err = train[t] - pred;
    if (t >= m) {
      sse += err * err;
    }

    const prevLevel = level;
    const prevSeasonal = seasonals[sIdx];
    level = alpha * (train[t] - prevSeasonal) + (1 - alpha) * (level + trend);
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
    seasonals[sIdx] = gamma * (train[t] - level) + (1 - gamma) * prevSeasonal;
  }

  return { fitted, level, trend, seasonals, sse };
}

function fitHoltWinters(
  train: number[],
  seasonalPeriod: number,
  autoTune: boolean,
  alphaInit: number,
  betaInit: number,
  gammaInit: number
): RawFitOutput {
  const m = Math.max(2, Math.min(seasonalPeriod, Math.floor(train.length / 2)));

  // Fallback to Holt's linear trend if insufficient history for seasonality
  if (train.length < m * 2) {
    const fallback = fitHoltLinear(train, autoTune, alphaInit, betaInit);
    return {
      ...fallback,
      fittedParams: {
        ...fallback.fittedParams,
        Note: `Need ≥ ${seasonalPeriod * 2} training points for seasonality; fell back to Holt`,
      },
    };
  }

  let bestAlpha = alphaInit;
  let bestBeta = betaInit;
  let bestGamma = gammaInit;
  let bestRun = runHoltWintersAdditive(train, m, bestAlpha, bestBeta, bestGamma);

  if (autoTune) {
    const alphas = [0.15, 0.3, 0.45, 0.65];
    const betas = [0.02, 0.08, 0.18, 0.3];
    const gammas = [0.1, 0.25, 0.45, 0.65];
    for (const a of alphas) {
      for (const b of betas) {
        for (const g of gammas) {
          const res = runHoltWintersAdditive(train, m, a, b, g);
          if (res.sse < bestRun.sse) {
            bestRun = res;
            bestAlpha = a;
            bestBeta = b;
            bestGamma = g;
          }
        }
      }
    }
  }

  const n = train.length;
  const predictedFuture = (steps: number) => {
    const out: number[] = [];
    for (let h = 1; h <= steps; h++) {
      const sIdx = (n + h - 1) % m;
      out.push(bestRun.level + h * bestRun.trend + bestRun.seasonals[sIdx]);
    }
    return out;
  };

  return {
    fittedTrain: bestRun.fitted,
    predictedFuture,
    equationSummary: `ŷ(t+h) = ℓₜ + h·bₜ + s_(t+h−${m})`,
    fittedParams: {
      'Season Period (m)': m,
      'α (Level)': Number(bestAlpha.toFixed(2)),
      'β (Trend)': Number(bestBeta.toFixed(2)),
      'γ (Seasonal)': Number(bestGamma.toFixed(2)),
      'Final Trend': `${bestRun.trend >= 0 ? '+' : ''}${bestRun.trend.toFixed(2)} / period`,
    },
  };
}

export function decomposeTimeSeries(
  points: ProcessedPoint[],
  seasonalPeriod: number
): DecompositionPoint[] {
  const n = points.length;
  const vals = points.map((p) => p.cleanedValue);
  const m = Math.max(2, Math.min(seasonalPeriod, Math.floor(n / 2)));

  // Step 1: Centered Moving Average (2xM for even m, M for odd m)
  const trend: Array<number | null> = new Array(n).fill(null);
  const half = Math.floor(m / 2);

  if (m % 2 === 1) {
    for (let i = half; i < n - half; i++) {
      let sum = 0;
      for (let j = i - half; j <= i + half; j++) sum += vals[j];
      trend[i] = sum / m;
    }
  } else {
    for (let i = half; i < n - half; i++) {
      let sum = 0.5 * vals[i - half] + 0.5 * vals[i + half];
      for (let j = i - half + 1; j < i + half; j++) sum += vals[j];
      trend[i] = sum / m;
    }
  }

  // Step 2: Average detrended seasonal component per phase
  const phaseBuckets: number[][] = Array.from({ length: m }, () => []);
  for (let i = 0; i < n; i++) {
    if (trend[i] !== null) {
      phaseBuckets[i % m].push(vals[i] - trend[i]!);
    }
  }

  let rawSeasonal = phaseBuckets.map((bucket) =>
    bucket.length > 0 ? bucket.reduce((a, b) => a + b, 0) / bucket.length : 0
  );
  const meanSeasonal = rawSeasonal.reduce((a, b) => a + b, 0) / m;
  rawSeasonal = rawSeasonal.map((s) => s - meanSeasonal);

  return points.map((pt, i) => {
    const s = rawSeasonal[i % m];
    const t = trend[i];
    const r = t !== null ? pt.cleanedValue - t - s : null;
    return {
      date: pt.date,
      observed: Number(pt.cleanedValue.toFixed(2)),
      trend: t !== null ? Number(t.toFixed(2)) : null,
      seasonal: Number(s.toFixed(2)),
      residual: r !== null ? Number(r.toFixed(2)) : null,
    };
  });
}

function fitSeasonalDecomposition(train: number[], seasonalPeriod: number): RawFitOutput {
  const n = train.length;
  const m = Math.max(2, Math.min(seasonalPeriod, Math.floor(n / 2)));

  // First extract additive seasonal factors via detrending against linear regression
  const lin = fitLinearOLS(train);
  const phaseBuckets: number[][] = Array.from({ length: m }, () => []);
  for (let i = 0; i < n; i++) {
    phaseBuckets[i % m].push(train[i] - lin.fittedTrain[i]);
  }
  let seasonal = phaseBuckets.map((b) =>
    b.length > 0 ? b.reduce((a, c) => a + c, 0) / b.length : 0
  );
  const meanS = seasonal.reduce((a, b) => a + b, 0) / m;
  seasonal = seasonal.map((s) => s - meanS);

  // Refit linear trend on seasonally-adjusted (deseasonalized) series
  const deseasonalized = train.map((v, i) => v - seasonal[i % m]);
  const trendFit = fitLinearOLS(deseasonalized);

  const fittedTrain = trendFit.fittedTrain.map((tr, i) => tr + seasonal[i % m]);
  const predictedFuture = (steps: number) => {
    const futureTrend = trendFit.predictedFuture(steps);
    return futureTrend.map((tr, h) => tr + seasonal[(n + h) % m]);
  };

  const peakAmplitude = Math.max(...seasonal) - Math.min(...seasonal);

  return {
    fittedTrain,
    predictedFuture,
    equationSummary: `ŷ(t) = Trend(t) + Seasonal(t mod ${m})`,
    fittedParams: {
      'Cycle Period (m)': m,
      'Trend Slope': trendFit.fittedParams.Slope,
      'Seasonal Swing': Number(peakAmplitude.toFixed(2)),
    },
  };
}

export function runPredictiveModel(
  modelId: ModelId,
  points: ProcessedPoint[],
  dataset: DatasetDefinition,
  trainSplitRatio: number,
  horizon: number,
  hyperparams: ModelHyperparams
): ModelRunResult {
  const n = points.length;
  const minTrain = Math.min(Math.max(4, Math.floor(n * 0.5)), n);
  const maxTrain = Math.max(minTrain, n - 2);
  const trainCount = Math.min(
    maxTrain,
    Math.max(minTrain, Math.round(n * trainSplitRatio))
  );
  const testCount = n - trainCount;

  const trainValues = points.slice(0, trainCount).map((p) => p.cleanedValue);
  const testValues = points.slice(trainCount).map((p) => p.cleanedValue);
  const allValues = points.map((p) => p.cleanedValue);

  const fitOn = (series: number[]): RawFitOutput => {
    switch (modelId) {
      case 'linear':
        return fitLinearOLS(series);
      case 'polynomial':
        return fitPolynomialRidge(series, hyperparams.polyDegree, hyperparams.ridgeLambda);
      case 'holt':
        return fitHoltLinear(
          series,
          hyperparams.autoTuneSmoothing,
          hyperparams.alpha,
          hyperparams.beta
        );
      case 'holt_winters':
        return fitHoltWinters(
          series,
          hyperparams.seasonalPeriod,
          hyperparams.autoTuneSmoothing,
          hyperparams.alpha,
          hyperparams.beta,
          hyperparams.gamma
        );
      case 'seasonal_decomp':
        return fitSeasonalDecomposition(series, hyperparams.seasonalPeriod);
    }
  };

  // 1. Fit on Training Split to evaluate true out-of-sample holdout predictions
  const backtestFit = fitOn(trainValues);
  const testPredictions = backtestFit.predictedFuture(testCount);
  const metrics = computeEvaluationMetrics(
    trainValues,
    backtestFit.fittedTrain,
    testValues,
    testPredictions
  );

  // 2. Refit on Full Cleaned Historical Series to generate production future forecast
  const fullFit = fitOn(allValues);
  const futurePredictions = fullFit.predictedFuture(horizon);

  // Estimate residual standard error for prediction intervals
  const fullResiduals = allValues.map((v, i) => v - fullFit.fittedTrain[i]);
  const fullSse = fullResiduals.reduce((acc, r) => acc + r * r, 0);
  const sigma = Math.sqrt(fullSse / Math.max(1, n - 2));
  const zSelected = hyperparams.confidenceLevel === 95 ? 1.96 : 1.2816;
  const z80 = 1.2816;

  const series: ForecastPoint[] = [];

  for (let i = 0; i < n; i++) {
    const isTrain = i < trainCount;
    const pred = isTrain ? backtestFit.fittedTrain[i] : testPredictions[i - trainCount];
    const actual = points[i].cleanedValue;
    const rawVal = points[i].rawValue;
    series.push({
      index: i,
      date: points[i].date,
      segment: isTrain ? 'train' : 'test',
      actual: Number(actual.toFixed(2)),
      rawActual: rawVal !== null ? Number(rawVal.toFixed(2)) : null,
      predicted: Number(pred.toFixed(2)),
      residual: Number((actual - pred).toFixed(2)),
      lowerBound: null,
      upperBound: null,
      lower80: null,
      upper80: null,
      isOutlier: points[i].isOutlier,
    });
  }

  const lastDate = points[n - 1]?.date ?? '2026-01';
  for (let h = 1; h <= horizon; h++) {
    const pred = futurePredictions[h - 1];
    // Uncertainty widens with sqrt(h) as forecast horizon extends further into future
    const stepSigma = sigma * Math.sqrt(1 + 0.14 * (h - 1));
    const margin = zSelected * stepSigma;
    const margin80 = z80 * stepSigma;

    series.push({
      index: n + h - 1,
      date: advanceDateLabel(lastDate, h, dataset.frequency),
      segment: 'forecast',
      actual: null,
      rawActual: null,
      predicted: Number(pred.toFixed(2)),
      residual: null,
      lowerBound: Number((pred - margin).toFixed(2)),
      upperBound: Number((pred + margin).toFixed(2)),
      lower80: Number((pred - margin80).toFixed(2)),
      upper80: Number((pred + margin80).toFixed(2)),
    });
  }

  const lastObserved = allValues[n - 1] ?? 1;
  const projectedEndValue = futurePredictions[futurePredictions.length - 1] ?? lastObserved;
  const projectedGrowthPct =
    Math.abs(lastObserved) > 1e-6
      ? ((projectedEndValue - lastObserved) / Math.abs(lastObserved)) * 100
      : 0;

  const meta = MODEL_CATALOG.find((m) => m.id === modelId)!;

  return {
    modelId,
    modelName: meta.name,
    family: meta.family,
    equationSummary: fullFit.equationSummary,
    fittedParams: fullFit.fittedParams,
    metrics,
    series,
    trainCount,
    testCount,
    horizon,
    projectedEndValue: Number(projectedEndValue.toFixed(2)),
    projectedGrowthPct: Number(projectedGrowthPct.toFixed(1)),
  };
}

export function runAllModelsComparison(
  points: ProcessedPoint[],
  dataset: DatasetDefinition,
  trainSplitRatio: number,
  horizon: number,
  hyperparams: ModelHyperparams
): ModelRunResult[] {
  return MODEL_CATALOG.map((item) =>
    runPredictiveModel(item.id, points, dataset, trainSplitRatio, horizon, hyperparams)
  );
}

export function exportForecastCsv(
  dataset: DatasetDefinition,
  result: ModelRunResult,
  confidenceLevel: number
): string {
  const headers = [
    'Date',
    'Segment',
    'Raw_Value',
    'Cleaned_Actual',
    `Predicted_${result.modelId}`,
    'Residual',
    `Lower_${confidenceLevel}CI`,
    `Upper_${confidenceLevel}CI`,
  ];

  const rows = result.series.map((pt) => [
    pt.date,
    pt.segment,
    pt.rawActual ?? '',
    pt.actual ?? '',
    pt.predicted,
    pt.residual ?? '',
    pt.lowerBound ?? '',
    pt.upperBound ?? '',
  ]);

  const metaComment = `# Dataset: ${dataset.name} | Model: ${result.modelName} | Holdout RMSE: ${result.metrics.rmse} | MAPE: ${result.metrics.mape}%`;
  return [metaComment, headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}
