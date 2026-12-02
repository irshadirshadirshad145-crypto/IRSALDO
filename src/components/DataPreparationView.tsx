import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Search, RotateCcw, Upload } from 'lucide-react';
import {
  DatasetDefinition,
  DuplicateStrategy,
  MissingStrategy,
  OutlierMethod,
  OutlierTreatment,
  PreprocessingConfig,
  PreprocessingResult,
  RowStatus,
} from '../types/analytics';
import { DEFAULT_PREPROCESSING_CONFIG } from '../lib/preprocessing';
import { formatMetricValue } from '../data/datasets';

interface DataPreparationViewProps {
  dataset: DatasetDefinition;
  config: PreprocessingConfig;
  onConfigChange: (next: PreprocessingConfig) => void;
  prepResult: PreprocessingResult;
  onOpenCsvImport: () => void;
}

type AuditFilter = 'all' | 'modified' | 'missing' | 'outliers';

const STATUS_LABELS: Record<RowStatus, string> = {
  original: 'Original',
  imputed: 'Imputed Missing',
  outlier_capped: 'Winsorized Outlier',
  outlier_interpolated: 'Interpolated Outlier',
  outlier_flagged: 'Outlier (Kept Raw)',
  duplicate_merged: 'Duplicate Merged',
  smoothed: 'Smoothed',
};

const STATUS_TEXT_CLASS: Record<RowStatus, string> = {
  original: 'text-slate-500',
  imputed: 'text-blue-700 font-medium',
  outlier_capped: 'text-amber-700 font-medium',
  outlier_interpolated: 'text-amber-700 font-medium',
  outlier_flagged: 'text-rose-700 font-medium',
  duplicate_merged: 'text-teal-700 font-medium',
  smoothed: 'text-slate-700 font-medium',
};

export const DataPreparationView: React.FC<DataPreparationViewProps> = ({
  dataset,
  config,
  onConfigChange,
  prepResult,
  onOpenCsvImport,
}) => {
  const [filter, setFilter] = useState<AuditFilter>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');

  const { points, summary } = prepResult;

  const comparisonChartData = useMemo(() => {
    return points.map((pt) => ({
      date: pt.date,
      raw: pt.rawValue,
      cleaned: pt.cleanedValue,
      imputedMarker: pt.wasMissing ? pt.cleanedValue : null,
      outlierRawMarker: pt.isOutlier && pt.rawValue !== null ? pt.rawValue : null,
    }));
  }, [points]);

  const filteredPoints = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return points.filter((pt) => {
      if (filter === 'modified' && pt.status === 'original') return false;
      if (filter === 'missing' && !pt.wasMissing) return false;
      if (filter === 'outliers' && !pt.isOutlier) return false;
      if (q) {
        return (
          pt.date.toLowerCase().includes(q) ||
          pt.statusDetail.toLowerCase().includes(q) ||
          STATUS_LABELS[pt.status].toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [points, filter, searchTerm]);

  const handleDisableCleaning = () => {
    onConfigChange({
      duplicateStrategy: 'first',
      missingStrategy: 'drop',
      outlierMethod: 'none',
      outlierSensitivity: 1.5,
      outlierTreatment: 'keep',
      smoothingWindow: 1,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header & Data Health Strip */}
      <section className="bg-white border border-slate-200 rounded-xl">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              Data Cleaning & Preprocessing Pipeline
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Inspect anomalies, resolve duplicates, impute missing observations, and smooth noise
              before model fitting.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleDisableCleaning}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Raw Uncleaned Baseline
            </button>
            <button
              type="button"
              onClick={() => onConfigChange(DEFAULT_PREPROCESSING_CONFIG)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Recommended Cleaning
            </button>
            <button
              type="button"
              onClick={onOpenCsvImport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Import CSV
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="px-5 py-4">
            <p className="text-xs font-medium text-slate-500">Observations</p>
            <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
              {summary.cleanedRowCount}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
              from {summary.rawRowCount} raw rows
            </p>
          </div>

          <div className="px-5 py-4">
            <p className="text-xs font-medium text-slate-500">Missing Values</p>
            <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-blue-700">
              {summary.missingCount}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {summary.missingImputed} imputed · {summary.missingDropped} dropped
            </p>
          </div>

          <div className="px-5 py-4">
            <p className="text-xs font-medium text-slate-500">Outliers Detected</p>
            <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-amber-700">
              {summary.outliersDetected}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {summary.outliersTreated} corrected ·{' '}
              {summary.outliersDetected - summary.outliersTreated} raw
            </p>
          </div>

          <div className="px-5 py-4">
            <p className="text-xs font-medium text-slate-500">Duplicate Periods</p>
            <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-teal-700">
              {summary.duplicatesResolved}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 capitalize">
              Strategy: {config.duplicateStrategy}
            </p>
          </div>

          <div className="px-5 py-4">
            <p className="text-xs font-medium text-slate-500">Series Std. Deviation</p>
            <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
              {summary.stdAfter.toFixed(1)}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
              Raw σ: {summary.stdBefore.toFixed(1)}
            </p>
          </div>
        </div>
      </section>

      {/* Preprocessing Controls + Before/After Overlay Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Controls Column */}
        <section className="xl:col-span-4 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          <div className="px-5 py-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Transformation Rules
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Changes immediately update every model and evaluation metric.
            </p>
          </div>

          <div className="p-5 space-y-4">
            <div>
              <label
                htmlFor="dup-strategy"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                1. Duplicate Timestamps
              </label>
              <select
                id="dup-strategy"
                value={config.duplicateStrategy}
                onChange={(e) =>
                  onConfigChange({
                    ...config,
                    duplicateStrategy: e.target.value as DuplicateStrategy,
                  })
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900"
              >
                <option value="average">Average duplicate values</option>
                <option value="first">Keep first recorded value</option>
                <option value="last">Keep latest recorded value</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="missing-strategy"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                2. Missing Value Imputation
              </label>
              <select
                id="missing-strategy"
                value={config.missingStrategy}
                onChange={(e) =>
                  onConfigChange({
                    ...config,
                    missingStrategy: e.target.value as MissingStrategy,
                  })
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900"
              >
                <option value="linear">Linear interpolation between neighbors</option>
                <option value="seasonal">Seasonal phase average</option>
                <option value="forward">Forward fill (last observation carried)</option>
                <option value="drop">Drop missing rows</option>
              </select>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-3">
              <label
                htmlFor="outlier-method"
                className="block text-xs font-medium text-slate-700"
              >
                3. Outlier Detection Method
              </label>
              <select
                id="outlier-method"
                value={config.outlierMethod}
                onChange={(e) => {
                  const method = e.target.value as OutlierMethod;
                  onConfigChange({
                    ...config,
                    outlierMethod: method,
                    outlierSensitivity: method === 'iqr' ? 1.5 : 2.5,
                  });
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900"
              >
                <option value="iqr">Local Detrended IQR Fence</option>
                <option value="zscore">Modified Z-Score (MAD Robust)</option>
                <option value="none">Disabled (No outlier detection)</option>
              </select>

              {config.outlierMethod !== 'none' && (
                <>
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-slate-600">
                        {config.outlierMethod === 'iqr'
                          ? 'IQR Multiplier'
                          : 'Z-Score Threshold'}
                      </span>
                      <span className="font-mono tabular-nums font-medium text-slate-900">
                        {config.outlierSensitivity.toFixed(1)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={config.outlierMethod === 'iqr' ? 1.0 : 1.5}
                      max={config.outlierMethod === 'iqr' ? 3.5 : 4.0}
                      step={0.1}
                      value={config.outlierSensitivity}
                      onChange={(e) =>
                        onConfigChange({
                          ...config,
                          outlierSensitivity: Number(e.target.value),
                        })
                      }
                      className="w-full"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="outlier-treatment"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Outlier Treatment Action
                    </label>
                    <select
                      id="outlier-treatment"
                      value={config.outlierTreatment}
                      onChange={(e) =>
                        onConfigChange({
                          ...config,
                          outlierTreatment: e.target.value as OutlierTreatment,
                        })
                      }
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900"
                    >
                      <option value="interpolate">Replace via neighbor interpolation</option>
                      <option value="winsorize">Winsorize (cap to fence boundary)</option>
                      <option value="keep">Flag only (keep raw values)</option>
                    </select>
                  </div>
                </>
              )}
            </div>

            <div className="pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-medium text-slate-700">
                  4. Centered Moving Average Smoothing
                </span>
              </div>
              <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg w-full">
                {([1, 3, 5] as const).map((win) => (
                  <button
                    key={win}
                    type="button"
                    onClick={() =>
                      onConfigChange({ ...config, smoothingWindow: win })
                    }
                    className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      config.smoothingWindow === win
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {win === 1 ? 'None' : `${win}-Period`}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Visual Before vs After Overlay */}
        <section className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Raw vs. Cleaned Signal Overlay
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Verify how missing gaps are bridged and extreme spikes are stabilized prior to
                training.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-0.5 bg-slate-300 inline-block" />
                Raw Observed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-0.5 bg-blue-700 inline-block" />
                Cleaned Series
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-600 inline-block" />
                Raw Outlier
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-teal-600 inline-block" />
                Imputed Point
              </span>
            </div>
          </div>

          <div className="p-6">
            <div className="h-[340px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={comparisonChartData}
                  margin={{ top: 10, right: 20, left: 6, bottom: 8 }}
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
                  />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const d = payload[0]?.payload;
                      return (
                        <div className="bg-white border border-slate-200 rounded-lg shadow-md px-3.5 py-2.5 text-xs space-y-1">
                          <div className="font-mono font-semibold text-slate-900 border-b border-slate-100 pb-1">
                            {label}
                          </div>
                          <div className="flex justify-between gap-6">
                            <span className="text-slate-500">Raw Value</span>
                            <span className="font-mono tabular-nums text-slate-700">
                              {d.raw === null
                                ? 'Missing (null)'
                                : formatMetricValue(d.raw, dataset, 2)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-6">
                            <span className="text-blue-700">Cleaned Value</span>
                            <span className="font-mono tabular-nums font-semibold text-blue-700">
                              {formatMetricValue(d.cleaned, dataset, 2)}
                            </span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="raw"
                    stroke="#cbd5e1"
                    strokeWidth={1.75}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="cleaned"
                    stroke="#1d4ed8"
                    strokeWidth={2.25}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Scatter
                    dataKey="outlierRawMarker"
                    fill="#e11d48"
                    isAnimationActive={false}
                  />
                  <Scatter
                    dataKey="imputedMarker"
                    fill="#0d9488"
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>
      </div>

      {/* High-Density Searchable Audit Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-base font-semibold text-slate-900">
              Observation Audit Ledger
            </h2>
            <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
              {(
                [
                  ['all', `All (${points.length})`],
                  ['modified', 'Modified Only'],
                  ['missing', `Missing (${summary.missingImputed})`],
                  ['outliers', `Outliers (${summary.outliersDetected})`],
                ] as Array<[AuditFilter, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    filter === key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter by period or note..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-blue-700"
            />
          </div>
        </div>

        <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="px-6 py-2.5 text-left font-medium">Period</th>
                <th className="px-6 py-2.5 text-right font-medium">Raw Value</th>
                <th className="px-6 py-2.5 text-right font-medium">Cleaned Value</th>
                <th className="px-6 py-2.5 text-right font-medium">Adjustment</th>
                <th className="px-6 py-2.5 text-left font-medium">Status</th>
                <th className="px-6 py-2.5 text-left font-medium">Audit Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPoints.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-xs text-slate-500">
                    No observations match the current filter.
                  </td>
                </tr>
              ) : (
                filteredPoints.map((pt) => {
                  const delta =
                    pt.rawValue !== null ? pt.cleanedValue - pt.rawValue : null;
                  return (
                    <tr
                      key={`${pt.date}-${pt.index}`}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="px-6 py-2.5 font-mono tabular-nums text-slate-900">
                        {pt.date}
                      </td>
                      <td className="px-6 py-2.5 text-right font-mono tabular-nums text-slate-500">
                        {pt.rawValue === null
                          ? 'Missing'
                          : formatMetricValue(pt.rawValue, dataset, 2)}
                      </td>
                      <td className="px-6 py-2.5 text-right font-mono tabular-nums font-medium text-slate-900">
                        {formatMetricValue(pt.cleanedValue, dataset, 2)}
                      </td>
                      <td className="px-6 py-2.5 text-right font-mono tabular-nums text-xs text-slate-600">
                        {delta === null
                          ? 'Imputed'
                          : Math.abs(delta) < 0.005
                          ? '0.00'
                          : `${delta > 0 ? '+' : ''}${delta.toFixed(2)}`}
                      </td>
                      <td className={`px-6 py-2.5 text-xs ${STATUS_TEXT_CLASS[pt.status]}`}>
                        {STATUS_LABELS[pt.status]}
                      </td>
                      <td className="px-6 py-2.5 text-xs text-slate-500">
                        {pt.statusDetail}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
