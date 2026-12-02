import React, { useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SlidersHorizontal, ArrowRight, RotateCcw } from 'lucide-react';
import {
  DatasetDefinition,
  ModelHyperparams,
  ModelId,
  ModelRunResult,
  PreprocessingSummary,
} from '../types/analytics';
import { formatMetricValue } from '../data/datasets';
import { DEFAULT_MODEL_HYPERPARAMS, MODEL_CATALOG } from '../lib/models';

interface ForecastStudioViewProps {
  dataset: DatasetDefinition;
  activeModelId: ModelId;
  onSelectModel: (id: ModelId) => void;
  activeResult: ModelRunResult;
  allResults: ModelRunResult[];
  trainSplit: number;
  onTrainSplitChange: (ratio: number) => void;
  horizon: number;
  onHorizonChange: (steps: number) => void;
  hyperparams: ModelHyperparams;
  onHyperparamsChange: (next: ModelHyperparams) => void;
  prepSummary: PreprocessingSummary;
  onNavigateToView: (view: 'data' | 'evaluation' | 'tutorial') => void;
}

interface ChartDatum {
  date: string;
  segment: 'train' | 'test' | 'forecast';
  trainActual: number | null;
  testActual: number | null;
  fitLine: number | null;
  forecastLine: number | null;
  compareLine: number | null;
  ciBand: [number, number] | null;
  rawOutlier: number | null;
  residual: number | null;
}

export const ForecastStudioView: React.FC<ForecastStudioViewProps> = ({
  dataset,
  activeModelId,
  onSelectModel,
  activeResult,
  allResults,
  trainSplit,
  onTrainSplitChange,
  horizon,
  onHorizonChange,
  hyperparams,
  onHyperparamsChange,
  prepSummary,
  onNavigateToView,
}) => {
  const [compareModelId, setCompareModelId] = useState<ModelId | 'none'>('none');
  const [showRawOutliers, setShowRawOutliers] = useState<boolean>(true);
  const [showIntervals, setShowIntervals] = useState<boolean>(true);

  const compareResult = useMemo(() => {
    if (compareModelId === 'none' || compareModelId === activeModelId) return null;
    return allResults.find((r) => r.modelId === compareModelId) ?? null;
  }, [compareModelId, activeModelId, allResults]);

  const bestModelByRmse = useMemo(() => {
    return [...allResults].sort((a, b) => a.metrics.rmse - b.metrics.rmse)[0];
  }, [allResults]);

  const splitBoundaryDate = useMemo(() => {
    const firstTest = activeResult.series.find((p) => p.segment === 'test');
    return firstTest?.date ?? null;
  }, [activeResult]);

  const forecastStartDate = useMemo(() => {
    const firstForecast = activeResult.series.find((p) => p.segment === 'forecast');
    return firstForecast?.date ?? null;
  }, [activeResult]);

  const chartData: ChartDatum[] = useMemo(() => {
    const lastTrainIdx = activeResult.trainCount - 1;
    const lastHistoricalIdx = activeResult.trainCount + activeResult.testCount - 1;

    return activeResult.series.map((pt, idx) => {
      const comparePt = compareResult?.series[idx];
      const isBridgeToTest = idx === lastTrainIdx;
      const isBridgeToForecast = idx === lastHistoricalIdx;

      return {
        date: pt.date,
        segment: pt.segment,
        trainActual: pt.segment === 'train' ? pt.actual : null,
        testActual:
          pt.segment === 'test' || isBridgeToTest ? pt.actual : null,
        fitLine: pt.segment !== 'forecast' ? pt.predicted : null,
        forecastLine:
          pt.segment === 'forecast' || isBridgeToForecast ? pt.predicted : null,
        compareLine: comparePt ? comparePt.predicted : null,
        ciBand:
          pt.segment === 'forecast' &&
          pt.lowerBound !== null &&
          pt.upperBound !== null
            ? [pt.lowerBound, pt.upperBound]
            : isBridgeToForecast && pt.predicted !== null
            ? [pt.predicted, pt.predicted]
            : null,
        rawOutlier:
          pt.isOutlier && pt.rawActual !== null ? pt.rawActual : null,
        residual: pt.residual,
      };
    });
  }, [activeResult, compareResult]);

  const futureRows = useMemo(() => {
    const forecastOnly = activeResult.series.filter((p) => p.segment === 'forecast');
    const lastHist = activeResult.series[activeResult.trainCount + activeResult.testCount - 1];
    const baseVal = lastHist?.actual ?? forecastOnly[0]?.predicted ?? 1;

    return forecastOnly.map((pt, idx) => {
      const prevVal = idx === 0 ? baseVal : forecastOnly[idx - 1].predicted;
      const periodDeltaPct =
        Math.abs(prevVal) > 1e-6 ? ((pt.predicted - prevVal) / Math.abs(prevVal)) * 100 : 0;
      return {
        ...pt,
        periodDeltaPct,
      };
    });
  }, [activeResult]);

  const activeMeta = MODEL_CATALOG.find((m) => m.id === activeModelId)!;

  return (
    <div className="space-y-6">
      {/* Top Dataset Context & KPI Strip */}
      <section className="bg-white border border-slate-200 rounded-xl">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              {dataset.name}
            </h1>
            <p className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>{dataset.domain}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{dataset.frequency} observations</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {prepSummary.cleanedRowCount} cleaned records ({prepSummary.missingImputed} imputed,{' '}
                {prepSummary.outliersTreated} outliers treated)
              </span>
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateToView('data')}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Adjust Cleaning Rules
            </button>
            <button
              type="button"
              onClick={() => onNavigateToView('evaluation')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-900 transition-colors whitespace-nowrap shrink-0"
            >
              Compare All 5 Models
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 4-column flat KPI strip with vertical hairlines */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="px-6 py-4">
            <p className="text-xs font-medium text-slate-500">Holdout MAPE</p>
            <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {activeResult.metrics.mape.toFixed(2)}%
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {activeResult.metrics.mape < 8
                ? 'High forecast precision'
                : activeResult.metrics.mape < 15
                ? 'Moderate error margin'
                : 'Consider seasonal model'}
            </p>
          </div>

          <div className="px-6 py-4">
            <p className="text-xs font-medium text-slate-500">Holdout RMSE</p>
            <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {formatMetricValue(activeResult.metrics.rmse, dataset, 2)}
            </p>
            <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
              MAE {formatMetricValue(activeResult.metrics.mae, dataset, 2)} · Test n={activeResult.testCount}
            </p>
          </div>

          <div className="px-6 py-4">
            <p className="text-xs font-medium text-slate-500">Holdout R² Fit</p>
            <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {activeResult.metrics.r2.toFixed(3)}
            </p>
            <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
              Train R² {activeResult.metrics.trainR2.toFixed(3)} · DW {activeResult.metrics.durbinWatson.toFixed(2)}
            </p>
          </div>

          <div className="px-6 py-4">
            <p className="text-xs font-medium text-slate-500">
              Projected Endpoint (T+{horizon})
            </p>
            <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-blue-700">
              {formatMetricValue(activeResult.projectedEndValue, dataset, 1)}
            </p>
            <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
              {activeResult.projectedGrowthPct >= 0 ? '+' : ''}
              {activeResult.projectedGrowthPct.toFixed(1)}% vs. latest observed
            </p>
          </div>
        </div>
      </section>

      {/* Main Workspace Split: Dominant Chart Canvas (Left) + Model Controls (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Dominant Visual Anchor: Interactive Forecast Chart */}
        <section className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Historical Fit, Holdout Validation & Future Forecast
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeResult.modelName} · {activeResult.family} ·{' '}
                {hyperparams.confidenceLevel}% prediction interval
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={showIntervals}
                  onChange={(e) => setShowIntervals(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                {hyperparams.confidenceLevel}% CI Band
              </label>

              <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={showRawOutliers}
                  onChange={(e) => setShowRawOutliers(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                Raw Outliers
              </label>

              <div className="flex items-center gap-1.5">
                <span className="text-slate-500">Overlay:</span>
                <select
                  aria-label="Compare with another model"
                  value={compareModelId}
                  onChange={(e) => setCompareModelId(e.target.value as ModelId | 'none')}
                  className="px-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-800"
                >
                  <option value="none">None</option>
                  {MODEL_CATALOG.filter((m) => m.id !== activeModelId).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.shortName}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Clean inline legend bar */}
          <div className="px-6 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600">
            <span className="inline-flex items-center gap-2">
              <span className="w-4 h-0.5 bg-slate-800 inline-block" />
              Train Actual ({activeResult.trainCount})
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-4 h-0.5 bg-teal-700 inline-block" />
              Holdout Test ({activeResult.testCount})
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-4 h-0.5 bg-blue-700 inline-block border-b border-dashed border-blue-700" />
              Model Fit & Forecast (+{horizon})
            </span>
            {showIntervals && (
              <span className="inline-flex items-center gap-2">
                <span className="w-3.5 h-2.5 bg-blue-100 border border-blue-200 inline-block rounded-xs" />
                {hyperparams.confidenceLevel}% Confidence Band
              </span>
            )}
            {compareResult && (
              <span className="inline-flex items-center gap-2">
                <span className="w-4 h-0.5 bg-amber-600 inline-block" />
                {compareResult.modelName}
              </span>
            )}
            {showRawOutliers && prepSummary.outliersDetected > 0 && (
              <span className="inline-flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-600 inline-block" />
                Raw Outlier ({prepSummary.outliersDetected})
              </span>
            )}
          </div>

          {/* Chart Viewport */}
          <div className="p-6">
            <div className="h-[400px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={chartData}
                  margin={{ top: 14, right: 20, left: 6, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: '#64748b', fontFamily: 'IBM Plex Mono' }}
                    tickLine={false}
                    axisLine={{ stroke: '#cbd5e1' }}
                    minTickGap={34}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b', fontFamily: 'IBM Plex Mono' }}
                    tickLine={false}
                    axisLine={false}
                    width={64}
                    tickFormatter={(v: number) =>
                      `${dataset.unitPrefix ?? ''}${v.toLocaleString('en-US', {
                        maximumFractionDigits: 0,
                      })}`
                    }
                  />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const datum = payload[0]?.payload as ChartDatum | undefined;
                      if (!datum) return null;
                      const actualVal = datum.trainActual ?? datum.testActual;
                      const predVal = datum.fitLine ?? datum.forecastLine;
                      return (
                        <div className="bg-white border border-slate-200 rounded-lg shadow-md px-3.5 py-2.5 text-xs space-y-1.5 min-w-[200px]">
                          <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-1">
                            <span className="font-mono font-semibold text-slate-900">
                              {label}
                            </span>
                            <span className="text-slate-500 capitalize">
                              {datum.segment === 'test'
                                ? 'Holdout Test'
                                : datum.segment === 'train'
                                ? 'Training'
                                : 'Forecast'}
                            </span>
                          </div>
                          {actualVal !== null && (
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-slate-600">Cleaned Actual</span>
                              <span className="font-mono tabular-nums font-medium text-slate-900">
                                {formatMetricValue(actualVal, dataset, 2)}
                              </span>
                            </div>
                          )}
                          {predVal !== null && (
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-blue-700">{activeMeta.shortName}</span>
                              <span className="font-mono tabular-nums font-semibold text-blue-700">
                                {formatMetricValue(predVal, dataset, 2)}
                              </span>
                            </div>
                          )}
                          {datum.compareLine !== null && compareResult && (
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-amber-700">{compareResult.modelName}</span>
                              <span className="font-mono tabular-nums font-medium text-amber-700">
                                {formatMetricValue(datum.compareLine, dataset, 2)}
                              </span>
                            </div>
                          )}
                          {datum.residual !== null && (
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-slate-500">Error (Residual)</span>
                              <span className="font-mono tabular-nums text-slate-700">
                                {datum.residual >= 0 ? '+' : ''}
                                {datum.residual.toFixed(2)}
                              </span>
                            </div>
                          )}
                          {datum.ciBand && datum.segment === 'forecast' && (
                            <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100">
                              <span className="text-slate-500">
                                {hyperparams.confidenceLevel}% Range
                              </span>
                              <span className="font-mono tabular-nums text-slate-700">
                                {formatMetricValue(datum.ciBand[0], dataset, 1)} –{' '}
                                {formatMetricValue(datum.ciBand[1], dataset, 1)}
                              </span>
                            </div>
                          )}
                          {datum.rawOutlier !== null && (
                            <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100">
                              <span className="text-rose-700">Raw Outlier</span>
                              <span className="font-mono tabular-nums text-rose-700 font-medium">
                                {formatMetricValue(datum.rawOutlier, dataset, 1)}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    }}
                  />

                  {splitBoundaryDate && (
                    <ReferenceLine
                      x={splitBoundaryDate}
                      stroke="#0f766e"
                      strokeDasharray="4 4"
                      label={{
                        value: 'Holdout Split',
                        position: 'insideTopLeft',
                        fill: '#0f766e',
                        fontSize: 11,
                      }}
                    />
                  )}

                  {forecastStartDate && (
                    <ReferenceLine
                      x={forecastStartDate}
                      stroke="#1d4ed8"
                      strokeDasharray="4 4"
                      label={{
                        value: 'Forecast Horizon',
                        position: 'insideTopLeft',
                        fill: '#1d4ed8',
                        fontSize: 11,
                      }}
                    />
                  )}

                  {showIntervals && (
                    <Area
                      type="monotone"
                      dataKey="ciBand"
                      stroke="none"
                      fill="#dbeafe"
                      fillOpacity={0.75}
                      isAnimationActive={false}
                      connectNulls={false}
                    />
                  )}

                  <Line
                    type="monotone"
                    dataKey="trainActual"
                    stroke="#0f172a"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />

                  <Line
                    type="monotone"
                    dataKey="testActual"
                    stroke="#0f766e"
                    strokeWidth={2.25}
                    dot={{ r: 2.5, fill: '#0f766e', strokeWidth: 0 }}
                    isAnimationActive={false}
                  />

                  <Line
                    type="monotone"
                    dataKey="fitLine"
                    stroke="#1d4ed8"
                    strokeWidth={2}
                    strokeOpacity={0.85}
                    dot={false}
                    isAnimationActive={false}
                  />

                  <Line
                    type="monotone"
                    dataKey="forecastLine"
                    stroke="#1d4ed8"
                    strokeWidth={2.5}
                    strokeDasharray="6 4"
                    dot={{ r: 3, fill: '#1d4ed8', strokeWidth: 0 }}
                    isAnimationActive={false}
                  />

                  {compareResult && (
                    <Line
                      type="monotone"
                      dataKey="compareLine"
                      stroke="#d97706"
                      strokeWidth={1.8}
                      strokeDasharray="3 3"
                      dot={false}
                      isAnimationActive={false}
                    />
                  )}

                  {showRawOutliers && (
                    <Scatter
                      dataKey="rawOutlier"
                      fill="#e11d48"
                      isAnimationActive={false}
                    />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            {/* Fitted Equation & Parameters Footer */}
            <div className="mt-5 pt-4 border-t border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-slate-500">Fitted Model Specification</p>
                <p className="text-sm font-mono text-slate-900 mt-0.5 break-all">
                  {activeResult.equationSummary}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                {Object.entries(activeResult.fittedParams).map(([k, v]) => (
                  <div key={k}>
                    <span className="text-slate-500">{k}: </span>
                    <span className="font-mono tabular-nums font-medium text-slate-900">
                      {v}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Right Model & Hyperparameter Configuration Panel */}
        <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          <div className="px-5 py-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-slate-600" />
              <h2 className="text-sm font-semibold text-slate-900">
                Model Selection & Parameters
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                onHyperparamsChange({
                  ...DEFAULT_MODEL_HYPERPARAMS,
                  seasonalPeriod: dataset.defaultSeasonalPeriod,
                });
                onTrainSplitChange(0.8);
                onHorizonChange(12);
              }}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              title="Reset model parameters"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>

          {/* Model Selector List */}
          <div className="p-4 space-y-1.5">
            <div className="flex items-center justify-between px-1 mb-2">
              <span className="text-xs font-medium text-slate-500">Candidate Models</span>
              <span className="text-xs text-slate-500">Holdout MAPE</span>
            </div>
            {MODEL_CATALOG.map((model) => {
              const run = allResults.find((r) => r.modelId === model.id);
              const isSelected = model.id === activeModelId;
              const isBest = bestModelByRmse?.modelId === model.id;
              return (
                <button
                  key={model.id}
                  type="button"
                  onClick={() => onSelectModel(model.id)}
                  className={`w-full text-left px-3.5 py-2.5 rounded-lg border transition-colors ${
                    isSelected
                      ? 'bg-blue-50/70 border-blue-700 text-slate-900'
                      : 'bg-white border-transparent hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium truncate">{model.name}</span>
                    <span className="text-xs font-mono tabular-nums font-medium text-slate-900 shrink-0">
                      {run ? `${run.metrics.mape.toFixed(1)}%` : '—'}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                    <span>{model.family}</span>
                    {isBest && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-teal-700 font-medium">Lowest RMSE</span>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
            <p className="px-1 pt-2 text-xs text-slate-500 leading-relaxed">
              {activeMeta.summary}
            </p>
          </div>

          {/* Split & Horizon Controls */}
          <div className="p-5 space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="horizon-slider" className="font-medium text-slate-700">
                  Forecast Horizon
                </label>
                <span className="font-mono tabular-nums text-slate-900 font-medium">
                  {horizon} periods
                </span>
              </div>
              <input
                id="horizon-slider"
                type="range"
                min={3}
                max={24}
                step={1}
                value={horizon}
                onChange={(e) => onHorizonChange(Number(e.target.value))}
                className="w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="split-slider" className="font-medium text-slate-700">
                  Chronological Train / Test Split
                </label>
                <span className="font-mono tabular-nums text-slate-900 font-medium">
                  {Math.round(trainSplit * 100)}% / {Math.round((1 - trainSplit) * 100)}%
                </span>
              </div>
              <input
                id="split-slider"
                type="range"
                min={60}
                max={90}
                step={5}
                value={Math.round(trainSplit * 100)}
                onChange={(e) => onTrainSplitChange(Number(e.target.value) / 100)}
                className="w-full"
              />
              <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                Train: {activeResult.trainCount} rows · Holdout Test: {activeResult.testCount} rows
              </p>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-medium text-slate-700">Prediction Interval</span>
              <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
                {([80, 95] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() =>
                      onHyperparamsChange({ ...hyperparams, confidenceLevel: lvl })
                    }
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      hyperparams.confidenceLevel === lvl
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lvl}% CI
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Model-Specific Hyperparameters */}
          <div className="p-5 space-y-4">
            <p className="text-xs font-medium text-slate-500">Algorithm Settings</p>

            {activeModelId === 'linear' && (
              <p className="text-xs text-slate-600 leading-relaxed">
                Closed-form Ordinary Least Squares requires no tuning parameters. It minimizes
                the sum of squared residuals across the training window.
              </p>
            )}

            {activeModelId === 'polynomial' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700">Polynomial Degree</span>
                  <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
                    {([2, 3] as const).map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        onClick={() =>
                          onHyperparamsChange({ ...hyperparams, polyDegree: deg })
                        }
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          hyperparams.polyDegree === deg
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Degree {deg}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <label htmlFor="ridge-slider" className="font-medium text-slate-700">
                      L2 Regularization (Ridge λ)
                    </label>
                    <span className="font-mono tabular-nums text-slate-900">
                      {hyperparams.ridgeLambda.toFixed(4)}
                    </span>
                  </div>
                  <input
                    id="ridge-slider"
                    type="range"
                    min={0}
                    max={0.05}
                    step={0.001}
                    value={hyperparams.ridgeLambda}
                    onChange={(e) =>
                      onHyperparamsChange({
                        ...hyperparams,
                        ridgeLambda: Number(e.target.value),
                      })
                    }
                    className="w-full"
                  />
                </div>
              </div>
            )}

            {(activeModelId === 'holt_winters' || activeModelId === 'seasonal_decomp') && (
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <label htmlFor="season-period" className="font-medium text-slate-700">
                    Seasonal Cycle Length (m)
                  </label>
                  <span className="font-mono tabular-nums text-slate-900">
                    {hyperparams.seasonalPeriod} periods
                  </span>
                </div>
                <input
                  id="season-period"
                  type="range"
                  min={2}
                  max={24}
                  step={1}
                  value={hyperparams.seasonalPeriod}
                  onChange={(e) =>
                    onHyperparamsChange({
                      ...hyperparams,
                      seasonalPeriod: Number(e.target.value),
                    })
                  }
                  className="w-full"
                />
              </div>
            )}

            {(activeModelId === 'holt' || activeModelId === 'holt_winters') && (
              <div className="space-y-3">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hyperparams.autoTuneSmoothing}
                    onChange={(e) =>
                      onHyperparamsChange({
                        ...hyperparams,
                        autoTuneSmoothing: e.target.checked,
                      })
                    }
                    className="rounded border-slate-300 text-blue-700"
                  />
                  Auto-optimize smoothing weights (grid search)
                </label>

                {!hyperparams.autoTuneSmoothing && (
                  <div className="space-y-3 pt-1">
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-600">Level α</span>
                        <span className="font-mono tabular-nums">{hyperparams.alpha.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0.05}
                        max={0.95}
                        step={0.05}
                        value={hyperparams.alpha}
                        onChange={(e) =>
                          onHyperparamsChange({ ...hyperparams, alpha: Number(e.target.value) })
                        }
                        className="w-full"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-600">Trend β</span>
                        <span className="font-mono tabular-nums">{hyperparams.beta.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0.01}
                        max={0.6}
                        step={0.01}
                        value={hyperparams.beta}
                        onChange={(e) =>
                          onHyperparamsChange({ ...hyperparams, beta: Number(e.target.value) })
                        }
                        className="w-full"
                      />
                    </div>
                    {activeModelId === 'holt_winters' && (
                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-slate-600">Seasonal γ</span>
                          <span className="font-mono tabular-nums">
                            {hyperparams.gamma.toFixed(2)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.05}
                          max={0.9}
                          step={0.05}
                          value={hyperparams.gamma}
                          onChange={(e) =>
                            onHyperparamsChange({
                              ...hyperparams,
                              gamma: Number(e.target.value),
                            })
                          }
                          className="w-full"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Projected Future Schedule Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Projected Forecast Schedule
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Out-of-sample future projections refit on all {prepSummary.cleanedRowCount} cleaned
              historical observations ({dataset.unit}).
            </p>
          </div>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {futureRows[0]?.date} — {futureRows[futureRows.length - 1]?.date}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                <th className="px-6 py-2.5 text-left font-medium">Forecast Period</th>
                <th className="px-6 py-2.5 text-right font-medium">Step</th>
                <th className="px-6 py-2.5 text-right font-medium">Point Forecast</th>
                <th className="px-6 py-2.5 text-right font-medium">
                  Lower {hyperparams.confidenceLevel}% CI
                </th>
                <th className="px-6 py-2.5 text-right font-medium">
                  Upper {hyperparams.confidenceLevel}% CI
                </th>
                <th className="px-6 py-2.5 text-right font-medium">Period Change</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {futureRows.map((row, idx) => (
                <tr key={row.date} className="hover:bg-slate-50/80 transition-colors">
                  <td className="px-6 py-2.5 font-mono tabular-nums text-slate-900 font-medium">
                    {row.date}
                  </td>
                  <td className="px-6 py-2.5 text-right font-mono tabular-nums text-slate-500">
                    T+{idx + 1}
                  </td>
                  <td className="px-6 py-2.5 text-right font-mono tabular-nums font-semibold text-blue-700">
                    {formatMetricValue(row.predicted, dataset, 2)}
                  </td>
                  <td className="px-6 py-2.5 text-right font-mono tabular-nums text-slate-600">
                    {formatMetricValue(row.lowerBound, dataset, 2)}
                  </td>
                  <td className="px-6 py-2.5 text-right font-mono tabular-nums text-slate-600">
                    {formatMetricValue(row.upperBound, dataset, 2)}
                  </td>
                  <td
                    className={`px-6 py-2.5 text-right font-mono tabular-nums ${
                      row.periodDeltaPct >= 0 ? 'text-teal-700' : 'text-rose-700'
                    }`}
                  >
                    {row.periodDeltaPct >= 0 ? '+' : ''}
                    {row.periodDeltaPct.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
