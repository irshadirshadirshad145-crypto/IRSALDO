import React, { useState } from 'react';
import { ArrowRight, Check, Play } from 'lucide-react';
import {
  DatasetDefinition,
  ModelId,
  ModelRunResult,
  PreprocessingSummary,
  WorkspaceView,
} from '../types/analytics';
import { formatMetricValue } from '../data/datasets';

interface TaskTutorialViewProps {
  dataset: DatasetDefinition;
  prepSummary: PreprocessingSummary;
  activeResult: ModelRunResult;
  allResults: ModelRunResult[];
  onRunExperiment: (experiment: 'raw_baseline' | 'recommended_clean' | 'compare_linear' | 'compare_hw' | 'inspect_residuals') => void;
  onNavigate: (view: WorkspaceView) => void;
  onSelectModel: (id: ModelId) => void;
}

interface LessonModule {
  id: string;
  number: string;
  title: string;
  objective: string;
  concept: string;
  formulaLabel: string;
  formula: string;
  practicalTakeaway: string;
  experimentLabel: string;
  action: () => void;
}

export const TaskTutorialView: React.FC<TaskTutorialViewProps> = ({
  dataset,
  prepSummary,
  activeResult,
  allResults,
  onRunExperiment,
  onNavigate,
  onSelectModel,
}) => {
  const [completedSteps, setCompletedSteps] = useState<Record<string, boolean>>({});
  const [activeLessonIndex, setActiveLessonIndex] = useState<number>(0);

  const linearRes = allResults.find((r) => r.modelId === 'linear');
  const hwRes = allResults.find((r) => r.modelId === 'holt_winters');
  const bestRes = [...allResults].sort((a, b) => a.metrics.rmse - b.metrics.rmse)[0];

  const toggleCompleted = (id: string) => {
    setCompletedSteps((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const lessons: LessonModule[] = [
    {
      id: 'clean',
      number: '01',
      title: 'Clean & Preprocess Historical Datasets',
      objective:
        'Eliminate missing periods, duplicate timestamps, and measurement spikes before fitting any trend line.',
      concept: `Predictive models minimize squared or absolute error across historical points. In "${dataset.name}", there are ${prepSummary.missingCount} missing entries, ${prepSummary.duplicatesResolved} duplicate periods, and ${prepSummary.outliersDetected} statistical anomalies. Leaving extreme spikes untreated pulls regression slopes upward and inflates confidence interval width.`,
      formulaLabel: 'Local Detrended IQR Fence',
      formula: 'Anomaly if (yₜ − median_local) ∉ [Q₁ − k·IQR, Q₃ + k·IQR]',
      practicalTakeaway:
        'Use linear or seasonal interpolation for gaps rather than dropping rows, because time-series models rely on uniform spacing between periods.',
      experimentLabel: 'Open Data Preparation & Inspect Anomalies',
      action: () => {
        setCompletedSteps((p) => ({ ...p, clean: true }));
        onRunExperiment('recommended_clean');
      },
    },
    {
      id: 'models',
      number: '02',
      title: 'Choose Between Regression & Time-Series Models',
      objective:
        'Understand when straight-line or curved regression suffices versus when adaptive seasonal smoothing is essential.',
      concept: `Ordinary Least Squares (Linear Regression) assumes a constant slope across the entire timeline, while Polynomial Regression captures smooth curvature. Time-series models like Holt-Winters track evolving level, slope, and recurring calendar cycles. On "${dataset.name}", Linear Regression produces ${linearRes ? `${linearRes.metrics.mape.toFixed(2)}%` : '—'} MAPE compared to ${hwRes ? `${hwRes.metrics.mape.toFixed(2)}%` : '—'} MAPE for Holt-Winters.`,
      formulaLabel: 'Holt-Winters Additive Forecast Equation',
      formula: 'ŷ(t + h) = ℓₜ + h·bₜ + s_(t + h − m)',
      practicalTakeaway:
        'Always compare a simple linear baseline against seasonal time-series models. Complexity is only justified when out-of-sample holdout error drops.',
      experimentLabel: `Apply Top Model (${bestRes?.modelName ?? 'Holt-Winters'}) in Studio`,
      action: () => {
        setCompletedSteps((p) => ({ ...p, models: true }));
        if (bestRes) {
          onSelectModel(bestRes.modelId);
        }
        onNavigate('studio');
      },
    },
    {
      id: 'evaluate',
      number: '03',
      title: 'Evaluate Model Accuracy via Chronological Holdout',
      objective:
        'Validate forecasts on unseen future periods—never judge a model solely on training fit.',
      concept: `Unlike random cross-validation, historical data must be split chronologically to prevent future data leakage. Foresight Lab trains on the first ${activeResult.trainCount} periods and tests blind on the final ${activeResult.testCount} periods. Watch both MAPE (percentage accuracy) and the Durbin-Watson statistic (currently ${activeResult.metrics.durbinWatson.toFixed(2)}): values near 2.0 confirm residuals resemble white noise.`,
      formulaLabel: 'Root Mean Squared Error (RMSE) & MAPE',
      formula: 'RMSE = √( (1/n) Σ (yᵢ − ŷᵢ)² )   |   MAPE = (100/n) Σ |yᵢ − ŷᵢ| / |yᵢ|',
      practicalTakeaway:
        'If Train R² is very high (e.g. >0.95) while Holdout R² collapses, your polynomial degree is too high or regularization λ is too low (overfitting).',
      experimentLabel: 'Inspect Model Benchmarks & Residual Plots',
      action: () => {
        setCompletedSteps((p) => ({ ...p, evaluate: true }));
        onRunExperiment('inspect_residuals');
      },
    },
    {
      id: 'forecast',
      number: '04',
      title: 'Communicate Forecasts & Prediction Uncertainty',
      objective:
        'Refit the validated model on 100% of cleaned history and report confidence intervals alongside point estimates.',
      concept: `Once model selection is validated on the holdout window, Foresight Lab refits "${activeResult.modelName}" across all ${prepSummary.cleanedRowCount} cleaned observations to forecast ${activeResult.horizon} periods ahead (ending at ${formatMetricValue(activeResult.projectedEndValue, dataset, 1)}). Because future shocks compound over time, the prediction interval widens proportionally to √h.`,
      formulaLabel: 'Horizon-Scaled Prediction Interval',
      formula: 'CI(t + h) = ŷ(t + h) ± z_(α/2) · σ_residual · √(1 + 0.14·(h − 1))',
      practicalTakeaway:
        'Decision-makers should plan capacity around the upper and lower 95% bounds—not just the center line—and export the forecast schedule for scenario modeling.',
      experimentLabel: 'Return to Forecast Studio & Adjust Horizon',
      action: () => {
        setCompletedSteps((p) => ({ ...p, forecast: true }));
        onNavigate('studio');
      },
    },
  ];

  const completedCount = Object.values(completedSteps).filter(Boolean).length;
  const currentLesson = lessons[activeLessonIndex];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="bg-white border border-slate-200 rounded-xl px-6 py-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Interactive Task Tutorial: Predictive Modeling Workflow
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Step-by-step walkthrough grounded live in <span className="font-medium text-slate-700">{dataset.name}</span>.
            Run each interactive lab step to observe real mathematical changes.
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-600">
          Progress: <span className="font-semibold text-slate-900">{completedCount} / {lessons.length}</span> steps completed
        </div>
      </section>

      {/* Interactive 2-Column Tutorial Walkthrough */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Chapter Selector */}
        <nav className="lg:col-span-4 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
          {lessons.map((lesson, idx) => {
            const isActive = idx === activeLessonIndex;
            const isDone = Boolean(completedSteps[lesson.id]);
            return (
              <button
                key={lesson.id}
                type="button"
                onClick={() => setActiveLessonIndex(idx)}
                className={`w-full text-left px-5 py-4 transition-colors flex items-start gap-3 ${
                  isActive ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <span
                  className={`font-mono text-xs mt-0.5 shrink-0 ${
                    isActive ? 'text-blue-700 font-semibold' : 'text-slate-400'
                  }`}
                >
                  {lesson.number}.
                </span>
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-sm font-medium leading-snug ${
                      isActive ? 'text-blue-900' : 'text-slate-900'
                    }`}
                  >
                    {lesson.title}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                    {lesson.objective}
                  </p>
                </div>
                {isDone && (
                  <Check className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" aria-label="Completed" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Active Lesson Stage */}
        <article className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <p className="text-xs font-mono text-blue-700">
                Module {currentLesson.number} of 04
              </p>
              <h2 className="text-lg font-semibold text-slate-900 mt-1">
                {currentLesson.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => toggleCompleted(currentLesson.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                completedSteps[currentLesson.id]
                  ? 'bg-teal-50 border-teal-200 text-teal-800'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {completedSteps[currentLesson.id] ? 'Marked Complete' : 'Mark Complete'}
            </button>
          </div>

          <div className="space-y-4 text-sm text-slate-700 leading-relaxed max-w-prose">
            <p>{currentLesson.concept}</p>
          </div>

          {/* Mathematical Reference Block (flat surface, subtle all-around border, NO thick left bar) */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-5 py-4">
            <p className="text-xs font-medium text-slate-500">{currentLesson.formulaLabel}</p>
            <p className="mt-1.5 font-mono text-sm text-slate-900 overflow-x-auto">
              {currentLesson.formula}
            </p>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-medium text-slate-500">Key Practical Guideline</p>
            <p className="text-sm text-slate-700 leading-relaxed max-w-prose">
              {currentLesson.practicalTakeaway}
            </p>
          </div>

          {/* Interactive Lab Trigger & Next Step */}
          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={currentLesson.action}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              {currentLesson.experimentLabel}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={activeLessonIndex === 0}
                onClick={() => setActiveLessonIndex((i) => Math.max(0, i - 1))}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={activeLessonIndex === lessons.length - 1}
                onClick={() =>
                  setActiveLessonIndex((i) => Math.min(lessons.length - 1, i + 1))
                }
                className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Next Module
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </article>
      </div>

      {/* Live Comparative Quick Experiments */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-semibold text-slate-900">
          Hands-On Diagnostic Experiments
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Run instant controlled experiments on the live workbench to observe how preprocessing
          and model structure alter holdout accuracy.
        </p>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                1. Test Uncleaned vs. Cleaned Data
              </h3>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Temporarily turn off outlier correction and drop missing rows to see how raw
                anomalies distort your holdout RMSE and confidence bands.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onRunExperiment('raw_baseline')}
              className="self-start px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              Switch to Raw Baseline
            </button>
          </div>

          <div className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                2. Linear Trend Underfitting Check
              </h3>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Fit plain Linear OLS on a seasonal dataset and inspect the wave-shaped residuals
                left behind in the diagnostic charts.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onRunExperiment('compare_linear')}
              className="self-start px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              Run Linear Baseline
            </button>
          </div>

          <div className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                3. Triple Exponential Seasonality
              </h3>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Apply Holt-Winters with auto-tuned α, β, γ weights and compare its holdout MAPE
                against regression benchmarks.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onRunExperiment('compare_hw')}
              className="self-start px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              Apply Holt-Winters
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
