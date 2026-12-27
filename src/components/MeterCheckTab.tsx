import { AlertTriangle, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AppLanguage, SavingTip } from '../../api/_lib/types';
import { fetchSavingTips, readMeterImage } from '../lib/api';
import {
  calculateMeterProjection,
  formatNumber,
  parseOptionalNumber,
} from '../lib/calculations';
import type { PreparedImage } from '../lib/imageUtils';
import { ImageUploader } from './ImageUploader';

export interface MeterCheckState {
  previewUrl: string | null;
  currentReading: number | null;
  currentReadingDate: string;
  billReadingOverride: number | null;
  billDateOverride: string;
  unitLimit: number;
  readabilityNote: string | null;
  displayText: string | null;
  tips: SavingTip[];
  tipsLanguage: AppLanguage;
}

interface MeterCheckTabProps {
  billPresentReading: number | null;
  billReadingDate: string;
  language: AppLanguage;
  onLanguageChange: (lang: AppLanguage) => void;
  state: MeterCheckState;
  onStateChange: (next: MeterCheckState) => void;
}

const LIMIT_PRESETS = [100, 200, 300, 400, 500];

export function MeterCheckTab({
  billPresentReading,
  billReadingDate,
  language,
  onLanguageChange,
  state,
  onStateChange,
}: MeterCheckTabProps) {
  const [isReading, setIsReading] = useState(false);
  const [isLoadingTips, setIsLoadingTips] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [tipsError, setTipsError] = useState<string | null>(null);
  const [pendingPreview, setPendingPreview] = useState<string | null>(null);
  const [lastTipsKey, setLastTipsKey] = useState<string>('');

  const effectiveBillReading =
    state.billReadingOverride !== null ? state.billReadingOverride : billPresentReading;
  const effectiveBillDate = state.billDateOverride || billReadingDate;

  const calc = calculateMeterProjection({
    billPresentReading: effectiveBillReading,
    billReadingDate: effectiveBillDate,
    currentMeterReading: state.currentReading,
    currentReadingDate: state.currentReadingDate,
    unitLimit: state.unitLimit,
  });

  const tipsKey = calc.isValid
    ? `${Math.round(calc.projectedUnits30Days)}-${calc.unitLimit}-${language}`
    : '';

  async function handleImageReady(prepared: PreparedImage) {
    setErrorMessage(null);
    setPendingPreview(prepared.previewUrl);
    setIsReading(true);

    try {
      const result = await readMeterImage(prepared.imageBase64, prepared.mimeType);
      if (!result.isValidMeter) {
        setErrorMessage(
          result.rejectionReason ||
            'This photo does not appear to be an electricity meter. Please upload a clear photo of the kWh meter display.'
        );
        setPendingPreview(null);
        return;
      }

      onStateChange({
        ...state,
        previewUrl: prepared.previewUrl,
        currentReading: result.reading,
        readabilityNote:
          result.reading === null
            ? result.readabilityNote ||
              'The meter reading could not be read reliably. Please enter the kWh digits manually.'
            : result.readabilityNote,
        displayText: result.displayText,
      });
      setPendingPreview(null);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not read the meter photo. Please try again.'
      );
      setPendingPreview(null);
    } finally {
      setIsReading(false);
    }
  }

  async function loadTips(force = false) {
    if (!calc.isValid) return;
    if (!force && tipsKey === lastTipsKey && state.tips.length === 3 && state.tipsLanguage === language) {
      return;
    }

    setTipsError(null);
    setIsLoadingTips(true);
    try {
      const response = await fetchSavingTips({
        unitsSinceBill: calc.unitsSinceBill,
        daysElapsed: calc.daysElapsed,
        dailyAverage: Number(calc.dailyAverage.toFixed(2)),
        projectedUnits30Days: Math.round(calc.projectedUnits30Days),
        unitLimit: calc.unitLimit,
        exceedsLimit: calc.exceedsLimit,
        language,
      });
      onStateChange({
        ...state,
        tips: response.tips.slice(0, 3),
        tipsLanguage: language,
      });
      setLastTipsKey(tipsKey);
    } catch (err) {
      setTipsError(
        err instanceof Error ? err.message : 'Could not load saving tips right now.'
      );
    } finally {
      setIsLoadingTips(false);
    }
  }

  useEffect(() => {
    const needsInitialTips = state.tips.length === 0;
    const needsLanguageUpdate = state.tips.length > 0 && state.tipsLanguage !== language;
    if (calc.isValid && (needsInitialTips || needsLanguageUpdate) && !isLoadingTips && !tipsError && tipsKey !== lastTipsKey) {
      void loadTips();
    }
    // Intentionally triggers only when valid calculation becomes available or language changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calc.isValid, tipsKey]);

  const progressWidth = Math.min(100, Math.max(0, calc.percentOfLimit));
  const activePreview = pendingPreview || state.previewUrl;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-ink">
          Meter Check
        </h1>
        <p className="max-w-2xl text-sm sm:text-[15px] text-ink-secondary leading-relaxed">
          Upload a meter photo and date to calculate your units used since the last bill, daily
          average, and projected 30-day usage against your unit limit.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-danger-line bg-danger-soft px-4 py-3.5 text-sm text-danger"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div className="space-y-0.5">
            <p className="font-semibold">Could not read meter</p>
            <p className="text-danger/90 leading-relaxed">{errorMessage}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Meter upload & inputs */}
        <section className="lg:col-span-5 space-y-5 rounded-xl border border-line bg-surface p-4 sm:p-5">
          <ImageUploader
            idPrefix="meter-upload"
            title="Upload meter photo"
            description="Take a straight-on photo of the screen showing cumulative kWh units."
            tips={[
              'Avoid glare or flash reflection directly over the LCD digits.',
              'Digital meters cycle screens—wait for the total kWh reading before snapping.',
            ]}
            previewUrl={activePreview}
            isLoading={isReading}
            loadingLabel="Reading your electricity meter..."
            onImageReady={handleImageReady}
            onClear={() => {
              setErrorMessage(null);
              setPendingPreview(null);
              onStateChange({
                ...state,
                previewUrl: null,
                displayText: null,
                readabilityNote: null,
              });
            }}
            onError={(msg) => setErrorMessage(msg)}
          />

          <div className="border-t border-line pt-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-1">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="meter-current-reading" className="text-xs font-medium text-ink-secondary">
                    Current meter reading (kWh)
                  </label>
                  {state.previewUrl && state.currentReading === null && (
                    <span className="text-[11px] font-medium text-warn">Please enter</span>
                  )}
                </div>
                <input
                  id="meter-current-reading"
                  type="text"
                  inputMode="decimal"
                  value={state.currentReading === null ? '' : String(state.currentReading)}
                  placeholder="e.g. 12725"
                  onChange={(e) =>
                    onStateChange({
                      ...state,
                      currentReading: parseOptionalNumber(e.target.value),
                    })
                  }
                  className={`w-full min-h-[44px] rounded-lg border px-3 py-2 font-mono text-sm tabular-nums text-ink focus:outline-none focus:ring-2 focus:ring-brand/25 focus:border-brand ${
                    state.previewUrl && state.currentReading === null
                      ? 'border-warn-line bg-warn-soft/50'
                      : 'border-line bg-surface'
                  }`}
                />
                {state.readabilityNote && (
                  <p className="text-xs text-warn leading-relaxed">{state.readabilityNote}</p>
                )}
                {state.displayText && (
                  <p className="text-xs text-ink-muted">
                    Screen text seen: <span className="font-mono">{state.displayText}</span>
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="meter-current-date" className="text-xs font-medium text-ink-secondary">
                  Meter photo date
                </label>
                <input
                  id="meter-current-date"
                  type="date"
                  value={state.currentReadingDate}
                  onChange={(e) =>
                    onStateChange({ ...state, currentReadingDate: e.target.value })
                  }
                  className="w-full min-h-[44px] rounded-lg border border-line bg-surface px-3 py-2 font-mono text-sm tabular-nums text-ink focus:outline-none focus:ring-2 focus:ring-brand/25 focus:border-brand"
                />
              </div>
            </div>

            <div className="border-t border-line pt-4 space-y-3">
              <p className="text-xs font-semibold text-ink">Reference from last bill</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="meter-bill-reading" className="text-xs text-ink-muted">
                    Bill present reading
                  </label>
                  <input
                    id="meter-bill-reading"
                    type="text"
                    inputMode="decimal"
                    value={effectiveBillReading === null ? '' : String(effectiveBillReading)}
                    placeholder="From Bill Decoder"
                    onChange={(e) =>
                      onStateChange({
                        ...state,
                        billReadingOverride: parseOptionalNumber(e.target.value),
                      })
                    }
                    className="w-full min-h-[42px] rounded-lg border border-line bg-surface px-3 py-1.5 font-mono text-sm tabular-nums text-ink focus:outline-none focus:ring-2 focus:ring-brand/25 focus:border-brand"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="meter-bill-date" className="text-xs text-ink-muted">
                    Bill reading date
                  </label>
                  <input
                    id="meter-bill-date"
                    type="date"
                    value={effectiveBillDate}
                    onChange={(e) =>
                      onStateChange({ ...state, billDateOverride: e.target.value })
                    }
                    className="w-full min-h-[42px] rounded-lg border border-line bg-surface px-3 py-1.5 font-mono text-sm tabular-nums text-ink focus:outline-none focus:ring-2 focus:ring-brand/25 focus:border-brand"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Right: Calculations, limit progress bar, and warning */}
        <section className="lg:col-span-7 space-y-6">
          <div className="rounded-xl border border-line bg-surface p-4 sm:p-6 space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
              <div>
                <h2 className="text-base font-semibold text-ink">30-day usage projection</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Calculated directly from your readings and dates
                </p>
              </div>
              <div className="space-y-1">
                <label htmlFor="unit-limit-input" className="block text-xs font-medium text-ink-secondary">
                  Monthly unit limit
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="unit-limit-input"
                    type="number"
                    min={1}
                    max={10000}
                    value={state.unitLimit || ''}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onStateChange({
                        ...state,
                        unitLimit: Number.isFinite(val) && val > 0 ? Math.round(val) : 0,
                      });
                    }}
                    className="w-24 min-h-[40px] rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-sm tabular-nums text-ink focus:outline-none focus:ring-2 focus:ring-brand/25 focus:border-brand"
                  />
                  <span className="text-xs text-ink-muted">units</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Quick unit limit presets">
              <span className="mr-1 text-xs text-ink-muted">Presets:</span>
              {LIMIT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onStateChange({ ...state, unitLimit: preset })}
                  className={`min-h-[36px] rounded-md px-3 py-1 text-xs font-mono tabular-nums font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    state.unitLimit === preset
                      ? 'bg-brand text-white'
                      : 'border border-line bg-surface text-ink-secondary hover:text-ink hover:bg-surface-muted'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            {!calc.isValid ? (
              <div className="rounded-lg bg-surface-muted px-4 py-6 text-center space-y-1.5">
                <p className="text-sm font-medium text-ink">Waiting for readings</p>
                <p className="mx-auto max-w-md text-xs text-ink-secondary leading-relaxed">
                  {calc.error}
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-line">
                  <div className="pt-2 sm:pt-0 sm:pr-4">
                    <p className="text-xs text-ink-muted">Since last bill</p>
                    <p className="mt-1 font-mono text-2xl font-semibold text-ink tabular-nums">
                      {formatNumber(calc.unitsSinceBill, 1)}
                    </p>
                    <p className="text-xs text-ink-secondary mt-0.5 tabular-nums">
                      units in {calc.daysElapsed} day{calc.daysElapsed === 1 ? '' : 's'}
                    </p>
                  </div>
                  <div className="pt-3 sm:pt-0 sm:px-4">
                    <p className="text-xs text-ink-muted">Daily average</p>
                    <p className="mt-1 font-mono text-2xl font-semibold text-ink tabular-nums">
                      {formatNumber(calc.dailyAverage, 1)}
                    </p>
                    <p className="text-xs text-ink-secondary mt-0.5">units per day</p>
                  </div>
                  <div className="pt-3 sm:pt-0 sm:pl-4">
                    <p className="text-xs text-ink-muted">30-day projection</p>
                    <p
                      className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                        calc.exceedsLimit ? 'text-danger' : 'text-ok'
                      }`}
                    >
                      {formatNumber(Math.round(calc.projectedUnits30Days))}
                    </p>
                    <p className="text-xs text-ink-secondary mt-0.5 tabular-nums">
                      limit: {formatNumber(calc.unitLimit)} units
                    </p>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-ink-secondary">
                      Projected cycle vs. {formatNumber(calc.unitLimit)}-unit limit
                    </span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        calc.exceedsLimit ? 'text-danger' : 'text-ok'
                      }`}
                    >
                      {Math.round(calc.percentOfLimit)}%
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-valuenow={Math.round(calc.projectedUnits30Days)}
                    aria-valuemin={0}
                    aria-valuemax={calc.unitLimit}
                    aria-label="Projected 30-day units compared to your limit"
                    className="h-3 w-full overflow-hidden rounded-full bg-surface-muted"
                  >
                    <div
                      className={`h-full rounded-full transition-[width,background-color] duration-300 ${
                        calc.exceedsLimit
                          ? 'bg-danger'
                          : calc.percentOfLimit >= 85
                          ? 'bg-warn'
                          : 'bg-brand'
                      }`}
                      style={{ width: `${progressWidth}%` }}
                    />
                  </div>
                </div>

                {calc.exceedsLimit ? (
                  <div
                    role="alert"
                    className="flex items-start gap-3 rounded-lg border border-danger-line bg-danger-soft px-4 py-3.5 text-sm text-danger"
                  >
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                    <div className="space-y-0.5">
                      <p className="font-semibold">
                        Projected to exceed your {formatNumber(calc.unitLimit)}-unit limit
                      </p>
                      <p className="text-danger/90 leading-relaxed tabular-nums">
                        At {formatNumber(calc.dailyAverage, 1)} units/day, your 30-day cycle is on
                        track for {formatNumber(Math.round(calc.projectedUnits30Days))} units—about{' '}
                        {formatNumber(Math.ceil(calc.differenceFromLimit))} units above your limit.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3 rounded-lg border border-line bg-ok-soft px-4 py-3.5 text-sm text-ok">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                    <div className="space-y-0.5">
                      <p className="font-semibold">Within your unit limit</p>
                      <p className="text-ok/90 leading-relaxed tabular-nums">
                        At {formatNumber(calc.dailyAverage, 1)} units/day, you have roughly{' '}
                        {formatNumber(Math.floor(Math.abs(calc.differenceFromLimit)))} units of
                        headroom below {formatNumber(calc.unitLimit)} units for a 30-day cycle.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 3 Saving tips */}
          <div className="rounded-xl border border-line bg-surface p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-ink">3 practical saving tips</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Everyday household habits tailored to your pace
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div
                  role="group"
                  aria-label="Saving tips language"
                  className="inline-flex items-center rounded-lg border border-line bg-surface-muted p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => onLanguageChange('en')}
                    className={`min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      language === 'en' ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary'
                    }`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    onClick={() => onLanguageChange('ur')}
                    className={`min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                      language === 'ur' ? 'bg-surface text-ink shadow-xs' : 'text-ink-secondary'
                    }`}
                  >
                    اردو
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void loadTips(true)}
                  disabled={!calc.isValid || isLoadingTips}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1 text-xs font-medium text-ink hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  {isLoadingTips ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5 text-ink-secondary" aria-hidden="true" />
                  )}
                  {state.tips.length > 0 ? 'Refresh tips' : 'Get tips'}
                </button>
              </div>
            </div>

            {tipsError && (
              <div role="alert" className="rounded-lg border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs text-danger">
                {tipsError}
              </div>
            )}

            {isLoadingTips ? (
              <div className="space-y-3" aria-label="Generating saving tips">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-16 animate-pulse rounded-lg bg-surface-muted" />
                ))}
              </div>
            ) : state.tips.length === 0 ? (
              <p className="py-4 text-xs text-ink-muted leading-relaxed">
                Enter your last bill reading, current meter reading, and dates above to generate 3
                tailored electricity-saving tips.
              </p>
            ) : (
              <ol className="divide-y divide-line">
                {state.tips.map((tip, index) => (
                  <li
                    key={`${tip.title}-${index}`}
                    dir={state.tipsLanguage === 'ur' ? 'rtl' : 'ltr'}
                    className={`py-3.5 first:pt-1 last:pb-1 space-y-1 ${
                      state.tipsLanguage === 'ur' ? 'text-right font-urdu' : ''
                    }`}
                  >
                    <p className="text-sm font-semibold text-ink">
                      {state.tipsLanguage === 'ur' ? `${tip.title}` : `${index + 1}. ${tip.title}`}
                    </p>
                    <p className="text-sm text-ink-secondary leading-relaxed">{tip.detail}</p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
