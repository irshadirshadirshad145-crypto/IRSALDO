import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  DatasetDefinition,
  DecompositionPoint,
  ModelId,
  ModelRunResult,
} from '../types/analytics';
import { formatMetricValue } from '../data/datasets';

interface ModelEvaluationViewProps {
  dataset: DatasetDefinition;
  activeModelId: ModelId;
  onSelectModel: (id: ModelId) => void;
  activeResult: ModelRunResult;
  allResults: ModelRunResult[];
  decomposition: DecompositionPoint[];
  seasonalPeriod: number;
}

export const ModelEvaluationView: React.FC<ModelEvaluationViewProps> = ({
  dataset,
  activeModelId,
  onSelectModel,
  activeResult,
  allResults,
  decomposition,
  seasonalPeriod,
}) => {
  const rankedResults = useMemo(() => {
    return [...allResults].sort((a, b) => a.metrics.rmse - b.metrics.rmse);
  }, [allResults]);

  const bestModel = rankedResults[0];

  const residualSeries = useMemo(() => {
    return activeResult.series
      .filter((p) => p.segment !== 'forecast' && p.residual !== null)
      .map((p) => ({
        date: p.date,
        segment: p.segment,
        residual: p.residual!,
      }));
  }, [activeResult]);

  const scatterPoints = useMemo(() => {
    const train: Array<{ actual: number; predicted: number; date: string }> = [];
    const test: Array<{ actual: number; predicted: number; date: string }> = [];
    let minV = Infinity;
    let maxV = -Infinity;

    activeResult.series.forEach((p) => {
      if (p.segment === 'forecast' || p.actual === null) return;
      minV = Math.min(minV, p.actual, p.predicted);
      maxV = Math.max(maxV, p.actual, p.predicted);
      const item = { actual: p.actual, predicted: p.predicted, date: p.date };
      if (p.segment === 'train') train.push(item);
      else test.push(item);
    });

    const pad = Number.isFinite(maxV - minV) ? (maxV - minV) * 0.06 : 1;
    return {
      train,
      test,
      domainMin: Number.isFinite(minV) ? Math.floor(minV - pad) : 0,
      domainMax: Number.isFinite(maxV) ? Math.ceil(maxV + pad) : 100,
    };
  }, [activeResult]);

  const durbinWatsonNote = useMemo(() => {
    const dw = activeResult.metrics.durbinWatson;
    if (dw >= 1.5 && dw <= 2.5) {
      return 'Near 2.0 — residuals show minimal serial autocorrelation (well-specified structure).';
    }
    if (dw < 1.5) {
      return 'Below 1.5 — positive autocorrelation remains; a seasonal or curved model may capture unmodeled structure.';
    }
    return 'Above 2.5 — negative autocorrelation detected in holdout errors.';
  }, [activeResult.metrics.durbinWatson]);

  return (
    <div className="space-y-6">
      {/* Model Benchmark Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              Model Accuracy Benchmarks & Residual Diagnostics
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              All 5 models evaluated chronologically on the same {activeResult.trainCount}-row
              training window and {activeResult.testCount}-row unseen holdout window. Click any
              row to inspect its residuals.
            </p>
          </div>
          {bestModel && (
            <div className="text-xs text-slate-600">
              Top holdout performer:{' '}
              <span className="font-semibold text-teal-700">{bestModel.modelName}</span>{' '}
              <span className="font-mono tabular-nums text-slate-500">
                (MAPE {bestModel.metrics.mape.toFixed(2)}%)
              </span>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                <th className="px-6 py-2.5 text-left font-medium">Rank & Model</th>
                <th className="px-4 py-2.5 text-left font-medium">Family</th>
                <th className="px-4 py-2.5 text-right font-medium">Holdout RMSE</th>
                <th className="px-4 py-2.5 text-right font-medium">Holdout MAE</th>
                <th className="px-4 py-2.5 text-right font-medium">Holdout MAPE</th>
                <th className="px-4 py-2.5 text-right font-medium">Holdout R²</th>
                <th className="px-4 py-2.5 text-right font-medium">Train R²</th>
                <th className="px-4 py-2.5 text-right font-medium">Mean Bias</th>
                <th className="px-6 py-2.5 text-right font-medium">Durbin-Watson</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rankedResults.map((res, idx) => {
                const isSelected = res.modelId === activeModelId;
                return (
                  <tr
                    key={res.modelId}
                    onClick={() => onSelectModel(res.modelId)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="px-6 py-3">
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono tabular-nums text-xs text-slate-400 w-4">
                          {idx + 1}.
                        </span>
                        <span
                          className={`font-medium ${
                            isSelected ? 'text-blue-800' : 'text-slate-900'
                          }`}
                        >
                          {res.modelName}
                        </span>
                        {isSelected && (
                          <span className="text-xs text-blue-700 font-medium">· Active</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{res.family}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900">
                      {formatMetricValue(res.metrics.rmse, dataset, 2)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {formatMetricValue(res.metrics.mae, dataset, 2)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900">
                      {res.metrics.mape.toFixed(2)}%
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono tabular-nums font-medium ${
                        res.metrics.r2 >= 0.75
                          ? 'text-teal-700'
                          : res.metrics.r2 >= 0.4
                          ? 'text-slate-800'
                          : 'text-rose-700'
                      }`}
                    >
                      {res.metrics.r2.toFixed(3)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                      {res.metrics.trainR2.toFixed(3)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {res.metrics.bias >= 0 ? '+' : ''}
                      {res.metrics.bias.toFixed(2)}
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums text-slate-700">
                      {res.metrics.durbinWatson.toFixed(2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Residual Diagnostics: 2-Column Balanced Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Actual vs Predicted Scatter */}
        <section className="bg-white border border-slate-200 rounded-xl flex flex-col">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Actual vs. Predicted Calibration
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {activeResult.modelName} · Points closer to the 45° diagonal indicate higher accuracy.
            </p>
          </div>
          <div className="p-6 flex-1 flex flex-col justify-between">
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 10, right: 20, bottom: 20, left: 6 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    type="number"
                    dataKey="actual"
                    name="Actual"
                    domain={[scatterPoints.domainMin, scatterPoints.domainMax]}
                    tick={{ fontSize: 11, fill: '#64748b', fontFamily: 'IBM Plex Mono' }}
                    label={{
                      value: 'Actual Observed',
                      position: 'insideBottom',
                      offset: -10,
                      fontSize: 11,
                      fill: '#64748b',
                    }}
                  />
                  <YAxis
                    type="number"
                    dataKey="predicted"
                    name="Predicted"
                    domain={[scatterPoints.domainMin, scatterPoints.domainMax]}
                    tick={{ fontSize: 11, fill: '#64748b', fontFamily: 'IBM Plex Mono' }}
                    width={60}
                  />
                  <Tooltip
                    cursor={{ strokeDasharray: '3 3' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const pt = payload[0].payload as {
                        actual: number;
                        predicted: number;
                        date: string;
                      };
                      return (
                        <div className="bg-white border border-slate-200 rounded-lg shadow-md px-3 py-2 text-xs space-y-1">
                          <div className="font-mono font-semibold text-slate-900">{pt.date}</div>
                          <div className="font-mono tabular-nums text-slate-700">
                            Actual: {formatMetricValue(pt.actual, dataset, 2)}
                          </div>
                          <div className="font-mono tabular-nums text-blue-700">
                            Predicted: {formatMetricValue(pt.predicted, dataset, 2)}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <ReferenceLine
                    segment={[
                      { x: scatterPoints.domainMin, y: scatterPoints.domainMin },
                      { x: scatterPoints.domainMax, y: scatterPoints.domainMax },
                    ]}
                    stroke="#94a3b8"
                    strokeDasharray="4 4"
                  />
                  <Scatter
                    name="Training Fit"
                    data={scatterPoints.train}
                    fill="#64748b"
                    fillOpacity={0.55}
                    isAnimationActive={false}
                  />
                  <Scatter
                    name="Holdout Test"
                    data={scatterPoints.test}
                    fill="#1d4ed8"
                    isAnimationActive={false}
                  />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-400 inline-block" />
                  Training ({scatterPoints.train.length})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-700 inline-block" />
                  Holdout Test ({scatterPoints.test.length})
                </span>
              </div>
              <span className="font-mono tabular-nums text-slate-700">
                Holdout R² = {activeResult.metrics.r2.toFixed(3)}
              </span>
            </div>
          </div>
        </section>

        {/* Residuals Over Time Bar Chart */}
        <section className="bg-white border border-slate-200 rounded-xl flex flex-col">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Residual Errors Over Time (Actual − Predicted)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Random scatter around zero confirms unbiased predictions; repeating waves indicate
              unmodeled seasonality.
            </p>
          </div>
          <div className="p-6 flex-1 flex flex-col justify-between">
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={residualSeries}
                  margin={{ top: 10, right: 16, bottom: 8, left: 6 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: '#64748b', fontFamily: 'IBM Plex Mono' }}
                    tickLine={false}
                    minTickGap={34}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b', fontFamily: 'IBM Plex Mono' }}
                    tickLine={false}
                    axisLine={false}
                    width={54}
                  />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload || !payload.length) return null;
                      const pt = payload[0].payload as {
                        residual: number;
                        segment: string;
                      };
                      return (
                        <div className="bg-white border border-slate-200 rounded-lg shadow-md px-3 py-2 text-xs space-y-1">
                          <div className="font-mono font-semibold text-slate-900">
                            {label} · {pt.segment === 'test' ? 'Holdout' : 'Train'}
                          </div>
                          <div className="font-mono tabular-nums text-slate-700">
                            Residual: {pt.residual >= 0 ? '+' : ''}
                            {pt.residual.toFixed(2)}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <ReferenceLine y={0} stroke="#64748b" />
                  <Bar dataKey="residual" isAnimationActive={false}>
                    {residualSeries.map((entry, idx) => (
                      <Cell
                        key={`res-${idx}`}
                        fill={
                          entry.segment === 'test'
                            ? entry.residual >= 0
                              ? '#1d4ed8'
                              : '#e11d48'
                            : '#94a3b8'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
              <span>{durbinWatsonNote}</span>
              <span className="font-mono tabular-nums text-slate-700 shrink-0">
                DW = {activeResult.metrics.durbinWatson.toFixed(2)} · σ ={' '}
                {activeResult.metrics.residualStd.toFixed(2)}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Classical Time-Series Decomposition (Trend + Seasonality + Residual) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Time-Series Trend & Seasonality Decomposition
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Additive decomposition (<span className="font-mono">Observed = Trend + Seasonal + Remainder</span>)
              using cycle length <span className="font-mono tabular-nums">m = {seasonalPeriod}</span>.
            </p>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* Panel 1: Observed vs Trend */}
          <div>
            <p className="text-xs font-medium text-slate-600 mb-2">
              01. Observed Series & Centered Moving-Average Trend
            </p>
            <div className="h-[180px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={decomposition}
                  margin={{ top: 6, right: 20, left: 6, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 10, fill: '#64748b', fontFamily: 'IBM Plex Mono' }}
                    minTickGap={40}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: '#64748b', fontFamily: 'IBM Plex Mono' }}
                    width={58}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="observed"
                    name="Observed"
                    stroke="#cbd5e1"
                    strokeWidth={1.75}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="trend"
                    name="Trend"
                    stroke="#1d4ed8"
                    strokeWidth={2.25}
                    dot={false}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Panel 2: Seasonal Component */}
          <div className="pt-4 border-t border-slate-100">
            <p className="text-xs font-medium text-slate-600 mb-2">
              02. Recurring Seasonal Effect (Cycle Period = {seasonalPeriod})
            </p>
            <div className="h-[150px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={decomposition}
                  margin={{ top: 6, right: 20, left: 6, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 10, fill: '#64748b', fontFamily: 'IBM Plex Mono' }}
                    minTickGap={40}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: '#64748b', fontFamily: 'IBM Plex Mono' }}
                    width={58}
                    axisLine={false}
                    tickLine={false}
                  />
                  <ReferenceLine y={0} stroke="#94a3b8" />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="seasonal"
                    name="Seasonal"
                    stroke="#0f766e"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Panel 3: Remainder / Irregular Noise */}
          <div className="pt-4 border-t border-slate-100">
            <p className="text-xs font-medium text-slate-600 mb-2">
              03. Irregular Remainder (Noise After Removing Trend & Seasonality)
            </p>
            <div className="h-[140px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={decomposition}
                  margin={{ top: 6, right: 20, left: 6, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 10, fill: '#64748b', fontFamily: 'IBM Plex Mono' }}
                    minTickGap={40}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: '#64748b', fontFamily: 'IBM Plex Mono' }}
                    width={58}
                    axisLine={false}
                    tickLine={false}
                  />
                  <ReferenceLine y={0} stroke="#94a3b8" />
                  <Tooltip />
                  <Bar
                    dataKey="residual"
                    name="Remainder"
                    fill="#64748b"
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
