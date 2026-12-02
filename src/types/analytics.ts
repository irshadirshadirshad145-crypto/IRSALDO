export type Frequency = 'monthly' | 'quarterly' | 'weekly' | 'daily' | 'yearly';

export interface RawDataRow {
  id: string;
  date: string;
  value: number | null;
  note?: string;
}

export interface DatasetDefinition {
  id: string;
  name: string;
  domain: string;
  description: string;
  unit: string;
  unitPrefix?: string;
  unitSuffix?: string;
  frequency: Frequency;
  defaultSeasonalPeriod: number;
  recommendedModel: ModelId;
  rows: RawDataRow[];
  isCustom?: boolean;
}

export type DuplicateStrategy = 'average' | 'first' | 'last';
export type MissingStrategy = 'linear' | 'forward' | 'seasonal' | 'drop';
export type OutlierMethod = 'iqr' | 'zscore' | 'none';
export type OutlierTreatment = 'keep' | 'winsorize' | 'interpolate';

export interface PreprocessingConfig {
  duplicateStrategy: DuplicateStrategy;
  missingStrategy: MissingStrategy;
  outlierMethod: OutlierMethod;
  outlierSensitivity: number; // 1.5 for IQR, 2.5 for Z-score
  outlierTreatment: OutlierTreatment;
  smoothingWindow: 1 | 3 | 5;
}

export type RowStatus =
  | 'original'
  | 'imputed'
  | 'outlier_capped'
  | 'outlier_interpolated'
  | 'outlier_flagged'
  | 'duplicate_merged'
  | 'smoothed';

export interface ProcessedPoint {
  index: number;
  date: string;
  rawValue: number | null;
  cleanedValue: number;
  status: RowStatus;
  statusDetail: string;
  isOutlier: boolean;
  wasMissing: boolean;
  wasDuplicate: boolean;
}

export interface PreprocessingSummary {
  rawRowCount: number;
  cleanedRowCount: number;
  duplicatesResolved: number;
  missingCount: number;
  missingImputed: number;
  missingDropped: number;
  outliersDetected: number;
  outliersTreated: number;
  lowerFence: number | null;
  upperFence: number | null;
  meanBefore: number;
  meanAfter: number;
  stdBefore: number;
  stdAfter: number;
  minValue: number;
  maxValue: number;
}

export interface PreprocessingResult {
  points: ProcessedPoint[];
  summary: PreprocessingSummary;
}

export type ModelId =
  | 'linear'
  | 'polynomial'
  | 'holt'
  | 'holt_winters'
  | 'seasonal_decomp';

export interface ModelHyperparams {
  polyDegree: 2 | 3;
  ridgeLambda: number;
  seasonalPeriod: number;
  autoTuneSmoothing: boolean;
  alpha: number;
  beta: number;
  gamma: number;
  confidenceLevel: 80 | 95;
}

export interface EvaluationMetrics {
  rmse: number;
  mae: number;
  mape: number;
  r2: number;
  bias: number;
  residualStd: number;
  durbinWatson: number;
  trainRmse: number;
  trainR2: number;
}

export interface ForecastPoint {
  index: number;
  date: string;
  segment: 'train' | 'test' | 'forecast';
  actual: number | null;
  rawActual: number | null;
  predicted: number;
  residual: number | null;
  lowerBound: number | null;
  upperBound: number | null;
  lower80: number | null;
  upper80: number | null;
  isOutlier?: boolean;
}

export interface DecompositionPoint {
  date: string;
  observed: number;
  trend: number | null;
  seasonal: number;
  residual: number | null;
}

export interface ModelRunResult {
  modelId: ModelId;
  modelName: string;
  family: 'Regression' | 'Time-Series';
  equationSummary: string;
  fittedParams: Record<string, string | number>;
  metrics: EvaluationMetrics;
  series: ForecastPoint[];
  trainCount: number;
  testCount: number;
  horizon: number;
  projectedEndValue: number;
  projectedGrowthPct: number;
}

export type WorkspaceView = 'studio' | 'data' | 'evaluation' | 'tutorial';
