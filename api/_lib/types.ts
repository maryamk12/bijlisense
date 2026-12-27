export type AppLanguage = 'en' | 'ur';

export interface BillCharge {
  id: string;
  label: string;
  amount: number | null;
  category: string | null;
  explanationEn: string;
  explanationUr: string;
  needsReview: boolean;
}

export interface DecodedBill {
  company: string | null;
  billingMonth: string | null;
  consumerName: string | null;
  referenceNumber: string | null;
  readingDate: string | null;
  issueDate: string | null;
  previousReading: number | null;
  presentReading: number | null;
  units: number | null;
  amountPayableWithinDueDate: number | null;
  amountPayableAfterDueDate: number | null;
  dueDate: string | null;
  charges: BillCharge[];
  notes: string[];
}

export interface DecodeBillResponse {
  isValidBill: boolean;
  rejectionReason: string | null;
  bill: DecodedBill | null;
}

export interface ExplainChargesRequest {
  company: string | null;
  billingMonth: string | null;
  charges: Array<{
    id: string;
    label: string;
    amount: number | null;
    category?: string | null;
  }>;
}

export interface ExplainChargesResponse {
  explanations: Array<{
    id: string;
    explanationEn: string;
    explanationUr: string;
  }>;
}

export interface ReadMeterResponse {
  isValidMeter: boolean;
  rejectionReason: string | null;
  reading: number | null;
  displayText: string | null;
  readabilityNote: string | null;
}

export interface SavingTipsRequest {
  unitsSinceBill: number;
  daysElapsed: number;
  dailyAverage: number;
  projectedUnits30Days: number;
  unitLimit: number;
  exceedsLimit: boolean;
  language: AppLanguage;
}

export interface SavingTip {
  title: string;
  detail: string;
}

export interface SavingTipsResponse {
  tips: SavingTip[];
}

export interface DraftComplaintRequest {
  bill: DecodedBill;
  problemDescription: string;
  senderName: string;
  senderPhone: string;
  senderAddress: string;
  language: AppLanguage;
}

export interface DraftComplaintResponse {
  subject: string;
  letter: string;
  missingFields: string[];
}

export interface ApiErrorResponse {
  error: string;
  code?: string;
}
