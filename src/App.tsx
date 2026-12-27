import { FileSearch, FileText, Gauge, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AppLanguage, DecodedBill } from '../api/_lib/types';
import { BillDecoderTab } from './components/BillDecoderTab';
import { ComplaintWriterTab, type ComplaintState } from './components/ComplaintWriterTab';
import { MeterCheckTab, type MeterCheckState } from './components/MeterCheckTab';
import { createEmptyBill, getTodayIsoDate, normalizeToIsoDate } from './lib/calculations';

type TabId = 'decoder' | 'meter' | 'complaint';

const STORAGE_KEY = 'bijlisense_state_v1';

interface PersistedState {
  bill: DecodedBill;
  hasExtractedBill: boolean;
  language: AppLanguage;
  meter: Omit<MeterCheckState, 'previewUrl'>;
  complaint: ComplaintState;
}

function createInitialMeterState(): MeterCheckState {
  return {
    previewUrl: null,
    currentReading: null,
    currentReadingDate: getTodayIsoDate(),
    billReadingOverride: null,
    billDateOverride: '',
    unitLimit: 200,
    readabilityNote: null,
    displayText: null,
    tips: [],
    tipsLanguage: 'en',
  };
}

function createInitialComplaintState(): ComplaintState {
  return {
    problemDescription: '',
    senderName: '',
    senderPhone: '',
    senderAddress: '',
    subject: '',
    letter: '',
    missingFields: [],
    draftLanguage: 'en',
  };
}

function loadSavedState(): PersistedState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      bill: parsed.bill ? { ...createEmptyBill(), ...parsed.bill } : createEmptyBill(),
      hasExtractedBill: Boolean(parsed.hasExtractedBill),
      language: parsed.language === 'ur' ? 'ur' : 'en',
      meter: {
        ...createInitialMeterState(),
        ...(parsed.meter ?? {}),
        unitLimit:
          parsed.meter && typeof parsed.meter.unitLimit === 'number' && parsed.meter.unitLimit > 0
            ? parsed.meter.unitLimit
            : 200,
      },
      complaint: {
        ...createInitialComplaintState(),
        ...(parsed.complaint ?? {}),
      },
    };
  } catch {
    return null;
  }
}

const NAV_ITEMS: Array<{ id: TabId; label: string; shortLabel: string; icon: typeof FileSearch }> = [
  { id: 'decoder', label: 'Bill Decoder', shortLabel: 'Bill', icon: FileSearch },
  { id: 'meter', label: 'Meter Check', shortLabel: 'Meter', icon: Gauge },
  { id: 'complaint', label: 'Complaint Writer', shortLabel: 'Complaint', icon: FileText },
];

export default function App() {
  const initial = loadSavedState();

  const [activeTab, setActiveTab] = useState<TabId>('decoder');
  const [bill, setBill] = useState<DecodedBill>(() => initial?.bill ?? createEmptyBill());
  const [billPreviewUrl, setBillPreviewUrl] = useState<string | null>(null);
  const [hasExtractedBill, setHasExtractedBill] = useState<boolean>(
    () => initial?.hasExtractedBill ?? false
  );
  const [language, setLanguage] = useState<AppLanguage>(() => initial?.language ?? 'en');
  const [meterState, setMeterState] = useState<MeterCheckState>(() =>
    initial ? { ...initial.meter, previewUrl: null } : createInitialMeterState()
  );
  const [complaintState, setComplaintState] = useState<ComplaintState>(
    () => initial?.complaint ?? createInitialComplaintState()
  );
  const [confirmingReset, setConfirmingReset] = useState(false);

  // Persist non-image structured state locally so tab switches & reloads keep user edits
  useEffect(() => {
    try {
      const { previewUrl: _dropPreview, ...meterWithoutImage } = meterState;
      const toStore: PersistedState = {
        bill,
        hasExtractedBill,
        language,
        meter: meterWithoutImage,
        complaint: complaintState,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(toStore));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }, [bill, hasExtractedBill, language, meterState, complaintState]);

  function handleBillExtracted(nextBill: DecodedBill, previewUrl: string) {
    setBill(nextBill);
    setBillPreviewUrl(previewUrl);
    setHasExtractedBill(true);
    setMeterState((prev) => ({
      ...prev,
      billReadingOverride: null,
      billDateOverride: normalizeToIsoDate(nextBill.readingDate) || prev.billDateOverride,
      tips: [],
    }));
    setComplaintState((prev) => ({
      ...prev,
      senderName: prev.senderName || nextBill.consumerName || '',
    }));
  }

  function handleClearBill() {
    setBill(createEmptyBill());
    setBillPreviewUrl(null);
    setHasExtractedBill(false);
  }

  function handleResetAll() {
    setBill(createEmptyBill());
    setBillPreviewUrl(null);
    setHasExtractedBill(false);
    setMeterState(createInitialMeterState());
    setComplaintState(createInitialComplaintState());
    setConfirmingReset(false);
    setActiveTab('decoder');
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  const normalizedBillReadingDate = normalizeToIsoDate(bill.readingDate);

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Compact single-row sticky top bar */}
      <header className="sticky top-0 z-30 h-14 border-b border-line bg-surface/95 backdrop-blur-xs">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-6 px-4 sm:px-6">
          {/* Zone 1: Brand wordmark only */}
          <button
            type="button"
            onClick={() => setActiveTab('decoder')}
            className="text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0 cursor-pointer"
          >
            BijliSense
          </button>

          {/* Zone 2: Desktop single-line tab navigation */}
          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-7"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative inline-flex h-14 items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'text-brand'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-0.5 bg-brand"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single utility action */}
          <div className="flex items-center gap-2 shrink-0">
            {confirmingReset ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="min-h-[36px] rounded-lg bg-danger px-3 py-1 text-xs font-medium text-white hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Confirm reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingReset(false)}
                  className="min-h-[36px] rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary hover:text-ink whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingReset(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main workspace */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 sm:px-6 sm:py-8 md:pb-12">
        {activeTab === 'decoder' && (
          <BillDecoderTab
            bill={bill}
            billPreviewUrl={billPreviewUrl}
            hasExtractedBill={hasExtractedBill}
            language={language}
            onLanguageChange={setLanguage}
            onBillChange={setBill}
            onBillExtracted={handleBillExtracted}
            onClearBill={handleClearBill}
            onGoToMeterCheck={() => setActiveTab('meter')}
            onGoToComplaint={() => setActiveTab('complaint')}
          />
        )}

        {activeTab === 'meter' && (
          <MeterCheckTab
            billPresentReading={bill.presentReading}
            billReadingDate={normalizedBillReadingDate}
            language={language}
            onLanguageChange={setLanguage}
            state={meterState}
            onStateChange={setMeterState}
          />
        )}

        {activeTab === 'complaint' && (
          <ComplaintWriterTab
            bill={bill}
            language={language}
            onLanguageChange={setLanguage}
            state={complaintState}
            onStateChange={setComplaintState}
          />
        )}
      </main>

      {/* Quiet desktop footer */}
      <footer className="hidden md:block border-t border-line bg-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4 text-xs text-ink-muted">
          <span>BijliSense · Electricity Bill Detective for Pakistani households</span>
          <span>Verify all figures against your printed bill before submitting complaints</span>
        </div>
      </footer>

      {/* Mobile bottom tab bar (60px — header 56px + bottom 60px stays well under 15% of mobile viewport) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid h-[60px] grid-cols-3 border-t border-line bg-surface/95 backdrop-blur-xs md:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive ? 'text-brand' : 'text-ink-secondary'
              }`}
            >
              <Icon className="h-5 w-5" strokeWidth={isActive ? 2.25 : 1.75} aria-hidden="true" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
