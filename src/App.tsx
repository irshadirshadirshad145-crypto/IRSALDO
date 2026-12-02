import React, { useMemo, useState } from 'react';
import {
  LineChart as LineChartIcon,
  Sliders,
  BarChart3,
  BookOpen,
  Download,
  Upload,
  Menu,
  X,
} from 'lucide-react';
import { BUILTIN_DATASETS } from './data/datasets';
import {
  DEFAULT_PREPROCESSING_CONFIG,
  preprocessDataset,
} from './lib/preprocessing';
import {
  DEFAULT_MODEL_HYPERPARAMS,
  decomposeTimeSeries,
  exportForecastCsv,
  runAllModelsComparison,
} from './lib/models';
import {
  DatasetDefinition,
  ModelHyperparams,
  ModelId,
  PreprocessingConfig,
  WorkspaceView,
} from './types/analytics';
import { ForecastStudioView } from './components/ForecastStudioView';
import { DataPreparationView } from './components/DataPreparationView';
import { ModelEvaluationView } from './components/ModelEvaluationView';
import { TaskTutorialView } from './components/TaskTutorialView';
import { CsvImportModal } from './components/CsvImportModal';

const NAV_ITEMS: Array<{
  id: WorkspaceView;
  label: string;
  subtitle: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'studio',
    label: 'Forecast Studio',
    subtitle: 'Models & projections',
    icon: LineChartIcon,
  },
  {
    id: 'data',
    label: 'Data Preparation',
    subtitle: 'Clean & preprocess',
    icon: Sliders,
  },
  {
    id: 'evaluation',
    label: 'Model Evaluation',
    subtitle: 'Accuracy & residuals',
    icon: BarChart3,
  },
  {
    id: 'tutorial',
    label: 'Task Tutorial',
    subtitle: 'Guided walkthrough',
    icon: BookOpen,
  },
];

const VIEW_BREADCRUMB: Record<WorkspaceView, string> = {
  studio: 'Forecast Studio',
  data: 'Data Preparation',
  evaluation: 'Model Evaluation',
  tutorial: 'Task Tutorial',
};

export default function App() {
  const [datasets, setDatasets] = useState<DatasetDefinition[]>(BUILTIN_DATASETS);
  const [activeDatasetId, setActiveDatasetId] = useState<string>(BUILTIN_DATASETS[0].id);
  const [activeView, setActiveView] = useState<WorkspaceView>('studio');
  const [activeModelId, setActiveModelId] = useState<ModelId>(
    BUILTIN_DATASETS[0].recommendedModel
  );
  const [prepConfig, setPrepConfig] = useState<PreprocessingConfig>(
    DEFAULT_PREPROCESSING_CONFIG
  );
  const [trainSplit, setTrainSplit] = useState<number>(0.8);
  const [horizon, setHorizon] = useState<number>(12);
  const [hyperparams, setHyperparams] = useState<ModelHyperparams>({
    ...DEFAULT_MODEL_HYPERPARAMS,
    seasonalPeriod: BUILTIN_DATASETS[0].defaultSeasonalPeriod,
  });
  const [isCsvModalOpen, setIsCsvModalOpen] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const activeDataset = useMemo(
    () => datasets.find((d) => d.id === activeDatasetId) ?? datasets[0],
    [datasets, activeDatasetId]
  );

  const handleSelectDataset = (datasetId: string) => {
    const target = datasets.find((d) => d.id === datasetId);
    if (!target) return;
    setActiveDatasetId(datasetId);
    setActiveModelId(target.recommendedModel);
    setHyperparams((prev) => ({
      ...prev,
      seasonalPeriod: Math.max(2, target.defaultSeasonalPeriod),
    }));
    setMobileMenuOpen(false);
  };

  const handleImportDataset = (newDataset: DatasetDefinition) => {
    setDatasets((prev) => [newDataset, ...prev]);
    setActiveDatasetId(newDataset.id);
    setActiveModelId(newDataset.recommendedModel);
    setHyperparams((prev) => ({
      ...prev,
      seasonalPeriod: Math.max(2, newDataset.defaultSeasonalPeriod),
    }));
    setActiveView('data');
  };

  // Run real preprocessing pipeline
  const prepResult = useMemo(
    () =>
      preprocessDataset(
        activeDataset.rows,
        prepConfig,
        Math.max(2, hyperparams.seasonalPeriod)
      ),
    [activeDataset, prepConfig, hyperparams.seasonalPeriod]
  );

  // Run all 5 statistical models on the cleaned dataset
  const allModelResults = useMemo(
    () =>
      runAllModelsComparison(
        prepResult.points,
        activeDataset,
        trainSplit,
        horizon,
        hyperparams
      ),
    [prepResult.points, activeDataset, trainSplit, horizon, hyperparams]
  );

  const activeResult = useMemo(
    () =>
      allModelResults.find((r) => r.modelId === activeModelId) ?? allModelResults[0],
    [allModelResults, activeModelId]
  );

  // Compute additive decomposition for diagnostic plots
  const decomposition = useMemo(
    () => decomposeTimeSeries(prepResult.points, Math.max(2, hyperparams.seasonalPeriod)),
    [prepResult.points, hyperparams.seasonalPeriod]
  );

  const handleExportCsv = () => {
    const csv = exportForecastCsv(
      activeDataset,
      activeResult,
      hyperparams.confidenceLevel
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${activeDataset.id}_${activeResult.modelId}_forecast.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleTutorialExperiment = (
    experiment:
      | 'raw_baseline'
      | 'recommended_clean'
      | 'compare_linear'
      | 'compare_hw'
      | 'inspect_residuals'
  ) => {
    if (experiment === 'raw_baseline') {
      setPrepConfig({
        duplicateStrategy: 'first',
        missingStrategy: 'drop',
        outlierMethod: 'none',
        outlierSensitivity: 1.5,
        outlierTreatment: 'keep',
        smoothingWindow: 1,
      });
      setActiveView('data');
    } else if (experiment === 'recommended_clean') {
      setPrepConfig(DEFAULT_PREPROCESSING_CONFIG);
      setActiveView('data');
    } else if (experiment === 'compare_linear') {
      setActiveModelId('linear');
      setActiveView('evaluation');
    } else if (experiment === 'compare_hw') {
      setActiveModelId('holt_winters');
      setActiveView('studio');
    } else if (experiment === 'inspect_residuals') {
      setActiveView('evaluation');
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand Wordmark (single line, zero tags/subtitles) */}
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 shrink-0">
        <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          Foresight Lab
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Workflow Navigation */}
      <div className="p-3 space-y-1">
        <p className="px-3 pt-1 pb-1.5 text-xs font-medium text-slate-400">
          Analytics Workflow
        </p>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveView(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors ${
                isActive
                  ? 'bg-blue-50 text-blue-800'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive ? 'text-blue-700' : 'text-slate-400'
                }`}
              />
              <div className="min-w-0">
                <div className="text-sm font-medium leading-none truncate">
                  {item.label}
                </div>
                <div className="text-xs text-slate-500 mt-1 truncate">
                  {item.subtitle}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Historical Dataset Selector */}
      <div className="mt-2 pt-3 px-3 border-t border-slate-200 flex-1 overflow-y-auto">
        <div className="px-3 pb-2 flex items-center justify-between">
          <p className="text-xs font-medium text-slate-400">Historical Datasets</p>
          <button
            type="button"
            onClick={() => {
              setIsCsvModalOpen(true);
              setMobileMenuOpen(false);
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0"
          >
            <Upload className="w-3 h-3" />
            CSV
          </button>
        </div>

        <div className="space-y-1">
          {datasets.map((ds) => {
            const isSelected = ds.id === activeDataset.id;
            return (
              <button
                key={ds.id}
                type="button"
                onClick={() => handleSelectDataset(ds.id)}
                className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors ${
                  isSelected
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <div className="text-xs font-medium leading-snug truncate">
                  {ds.name}
                </div>
                <div
                  className={`text-xs mt-0.5 font-mono tabular-nums ${
                    isSelected ? 'text-slate-300' : 'text-slate-400'
                  }`}
                >
                  {ds.rows.length} rows · {ds.frequency}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Quiet Footer Action */}
      <div className="p-4 border-t border-slate-200 shrink-0">
        <button
          type="button"
          onClick={() => {
            setActiveView('tutorial');
            setMobileMenuOpen(false);
          }}
          className="w-full px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors text-center whitespace-nowrap"
        >
          Open Task Tutorial
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Fixed Sidebar (256px) */}
      <aside className="hidden lg:block w-64 shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 w-72 max-w-[85vw] bg-white h-full border-r border-slate-200">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Contextual Breadcrumb (Left) + Primary Action (Right) */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-2 text-sm min-w-0"
            >
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap shrink-0">
                {activeDataset.name}
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-slate-900 truncate">
                {VIEW_BREADCRUMB[activeView]}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export Forecast CSV
            </button>
          </div>
        </header>

        {/* Main Scrollable Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeView === 'studio' && (
            <ForecastStudioView
              dataset={activeDataset}
              activeModelId={activeModelId}
              onSelectModel={setActiveModelId}
              activeResult={activeResult}
              allResults={allModelResults}
              trainSplit={trainSplit}
              onTrainSplitChange={setTrainSplit}
              horizon={horizon}
              onHorizonChange={setHorizon}
              hyperparams={hyperparams}
              onHyperparamsChange={setHyperparams}
              prepSummary={prepResult.summary}
              onNavigateToView={(v) => setActiveView(v)}
            />
          )}

          {activeView === 'data' && (
            <DataPreparationView
              dataset={activeDataset}
              config={prepConfig}
              onConfigChange={setPrepConfig}
              prepResult={prepResult}
              onOpenCsvImport={() => setIsCsvModalOpen(true)}
            />
          )}

          {activeView === 'evaluation' && (
            <ModelEvaluationView
              dataset={activeDataset}
              activeModelId={activeModelId}
              onSelectModel={setActiveModelId}
              activeResult={activeResult}
              allResults={allModelResults}
              decomposition={decomposition}
              seasonalPeriod={Math.max(2, hyperparams.seasonalPeriod)}
            />
          )}

          {activeView === 'tutorial' && (
            <TaskTutorialView
              dataset={activeDataset}
              prepSummary={prepResult.summary}
              activeResult={activeResult}
              allResults={allModelResults}
              onRunExperiment={handleTutorialExperiment}
              onNavigate={setActiveView}
              onSelectModel={setActiveModelId}
            />
          )}
        </main>
      </div>

      <CsvImportModal
        isOpen={isCsvModalOpen}
        onClose={() => setIsCsvModalOpen(false)}
        onImport={handleImportDataset}
      />
    </div>
  );
}
