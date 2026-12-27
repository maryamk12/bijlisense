import { callWithRetry, GEMINI_MODEL, getGeminiClient, parseJsonResponse } from './gemini.ts';
import {
  BILL_DECODER_SCHEMA,
  BILL_DECODER_SYSTEM_INSTRUCTION,
  COMPLAINT_WRITER_SCHEMA,
  COMPLAINT_WRITER_SYSTEM_INSTRUCTION,
  EXPLAIN_CHARGES_SCHEMA,
  EXPLAIN_CHARGES_SYSTEM_INSTRUCTION,
  METER_READER_SCHEMA,
  METER_READER_SYSTEM_INSTRUCTION,
  SAVING_TIPS_SCHEMA,
  SAVING_TIPS_SYSTEM_INSTRUCTION,
} from './prompts.ts';
import type {
  DecodeBillResponse,
  DraftComplaintResponse,
  ExplainChargesResponse,
  ReadMeterResponse,
  SavingTipsResponse,
} from './types.ts';
import {
  cleanFiniteNumber,
  cleanNullableText,
  cleanText,
  validateDraftComplaintRequest,
  validateExplainChargesRequest,
  validateImageUpload,
  validateSavingTipsRequest,
} from './validators.ts';

interface RawDecodedBill {
  isValidBill?: boolean;
  rejectionReason?: string | null;
  company?: string | null;
  billingMonth?: string | null;
  consumerName?: string | null;
  referenceNumber?: string | null;
  readingDate?: string | null;
  issueDate?: string | null;
  previousReading?: number | null;
  presentReading?: number | null;
  units?: number | null;
  amountPayableWithinDueDate?: number | null;
  amountPayableAfterDueDate?: number | null;
  dueDate?: string | null;
  charges?: Array<{
    label?: string;
    amount?: number | null;
    category?: string | null;
    explanationEn?: string;
    explanationUr?: string;
    needsReview?: boolean;
  }>;
  notes?: string[];
}

export async function handleDecodeBill(body: unknown): Promise<DecodeBillResponse> {
  const image = validateImageUpload(body);
  const ai = getGeminiClient();

  const interaction = await callWithRetry(() =>
    ai.interactions.create({
      model: GEMINI_MODEL,
      system_instruction: BILL_DECODER_SYSTEM_INSTRUCTION,
      input: [
        {
          type: 'image',
          mime_type: image.mimeType,
          data: image.base64Data,
        },
        {
          type: 'text',
          text: 'Inspect this image. If it is a Pakistani electricity bill, extract all clearly readable values and itemized charges with simple English and Urdu explanations. Never guess unreadable fields—return null and note them.',
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: BILL_DECODER_SCHEMA,
      },
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    })
  );

  const parsed = parseJsonResponse<RawDecodedBill>(
    interaction.output_text,
    'The AI returned an unreadable response for this bill. Please try again with a clearer photo.'
  );

  if (!parsed.isValidBill) {
    return {
      isValidBill: false,
      rejectionReason:
        cleanNullableText(parsed.rejectionReason, 320) ||
        'This image does not appear to be an electricity bill. Please upload a clear photo of a Pakistani electricity bill.',
      bill: null,
    };
  }

  const rawCharges = Array.isArray(parsed.charges) ? parsed.charges : [];
  const charges = rawCharges
    .map((c, index) => {
      const label = cleanText(c.label, 120);
      if (!label) return null;
      return {
        id: `charge-${Date.now()}-${index}`,
        label,
        amount: cleanFiniteNumber(c.amount),
        category: cleanNullableText(c.category, 60),
        explanationEn:
          cleanText(c.explanationEn, 500) ||
          'Printed charge line from your bill. Please verify against the bill slip if unclear.',
        explanationUr:
          cleanText(c.explanationUr, 500) ||
          'یہ آپ کے بل پر درج ایک رقم ہے۔ اگر واضح نہ ہو تو برائے مہربانی بل سے تصدیق کریں۔',
        needsReview: Boolean(c.needsReview) || cleanFiniteNumber(c.amount) === null,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const notes = Array.isArray(parsed.notes)
    ? parsed.notes
        .filter((n): n is string => typeof n === 'string')
        .map((n) => cleanText(n, 240))
        .filter(Boolean)
        .slice(0, 10)
    : [];

  return {
    isValidBill: true,
    rejectionReason: null,
    bill: {
      company: cleanNullableText(parsed.company, 120),
      billingMonth: cleanNullableText(parsed.billingMonth, 60),
      consumerName: cleanNullableText(parsed.consumerName, 120),
      referenceNumber: cleanNullableText(parsed.referenceNumber, 80),
      readingDate: cleanNullableText(parsed.readingDate, 40),
      issueDate: cleanNullableText(parsed.issueDate, 40),
      previousReading: cleanFiniteNumber(parsed.previousReading),
      presentReading: cleanFiniteNumber(parsed.presentReading),
      units: cleanFiniteNumber(parsed.units),
      amountPayableWithinDueDate: cleanFiniteNumber(parsed.amountPayableWithinDueDate),
      amountPayableAfterDueDate: cleanFiniteNumber(parsed.amountPayableAfterDueDate),
      dueDate: cleanNullableText(parsed.dueDate, 40),
      charges,
      notes,
    },
  };
}

export async function handleExplainCharges(body: unknown): Promise<ExplainChargesResponse> {
  const req = validateExplainChargesRequest(body);
  const ai = getGeminiClient();

  const interaction = await callWithRetry(() =>
    ai.interactions.create({
      model: GEMINI_MODEL,
      system_instruction: EXPLAIN_CHARGES_SYSTEM_INSTRUCTION,
      input: JSON.stringify({
        company: req.company,
        billingMonth: req.billingMonth,
        charges: req.charges,
      }),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: EXPLAIN_CHARGES_SCHEMA,
      },
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    })
  );

  const parsed = parseJsonResponse<{
    explanations?: Array<{ id?: string; explanationEn?: string; explanationUr?: string }>;
  }>(interaction.output_text, 'Could not refresh charge explanations. Please try again.');

  const list = Array.isArray(parsed.explanations) ? parsed.explanations : [];
  return {
    explanations: list.map((item, idx) => ({
      id: cleanText(item.id, 64) || req.charges[idx]?.id || `charge-${idx + 1}`,
      explanationEn:
        cleanText(item.explanationEn, 500) ||
        'Charge line entered from your bill. Check the printed bill notes for exact details.',
      explanationUr:
        cleanText(item.explanationUr, 500) ||
        'یہ بل کی مد ہے۔ درست تفصیل کے لیے برائے مہربانی اپنے بل پر درج معلومات دیکھیں۔',
    })),
  };
}

export async function handleReadMeter(body: unknown): Promise<ReadMeterResponse> {
  const image = validateImageUpload(body);
  const ai = getGeminiClient();

  const interaction = await callWithRetry(() =>
    ai.interactions.create({
      model: GEMINI_MODEL,
      system_instruction: METER_READER_SYSTEM_INSTRUCTION,
      input: [
        {
          type: 'image',
          mime_type: image.mimeType,
          data: image.base64Data,
        },
        {
          type: 'text',
          text: 'Verify if this photo shows an electricity meter. If yes, read the cumulative kWh reading only if all digits are clearly legible; otherwise return null and tell the user why.',
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: METER_READER_SCHEMA,
      },
      generation_config: {
        thinking_level: 'minimal',
      },
      store: false,
    })
  );

  const parsed = parseJsonResponse<{
    isValidMeter?: boolean;
    rejectionReason?: string | null;
    reading?: number | null;
    displayText?: string | null;
    readabilityNote?: string | null;
  }>(interaction.output_text, 'Could not read the meter image response. Please try again.');

  if (!parsed.isValidMeter) {
    return {
      isValidMeter: false,
      rejectionReason:
        cleanNullableText(parsed.rejectionReason, 320) ||
        'This image does not appear to be an electricity meter. Please upload a clear photo of your meter display showing kWh.',
      reading: null,
      displayText: null,
      readabilityNote: null,
    };
  }

  return {
    isValidMeter: true,
    rejectionReason: null,
    reading: cleanFiniteNumber(parsed.reading),
    displayText: cleanNullableText(parsed.displayText, 120),
    readabilityNote: cleanNullableText(parsed.readabilityNote, 320),
  };
}

export async function handleSavingTips(body: unknown): Promise<SavingTipsResponse> {
  const req = validateSavingTipsRequest(body);
  const ai = getGeminiClient();

  const interaction = await callWithRetry(() =>
    ai.interactions.create({
      model: GEMINI_MODEL,
      system_instruction: SAVING_TIPS_SYSTEM_INSTRUCTION,
      input: JSON.stringify({
        unitsSinceLastBill: req.unitsSinceBill,
        daysElapsed: req.daysElapsed,
        dailyAverageUnits: req.dailyAverage,
        projected30DayUnits: req.projectedUnits30Days,
        userUnitLimit: req.unitLimit,
        exceedsLimit: req.exceedsLimit,
        language: req.language,
      }),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: SAVING_TIPS_SCHEMA,
      },
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    })
  );

  const parsed = parseJsonResponse<{ tips?: Array<{ title?: string; detail?: string }> }>(
    interaction.output_text,
    'Could not generate saving tips right now. Please try again.'
  );

  const tips = (Array.isArray(parsed.tips) ? parsed.tips : [])
    .slice(0, 3)
    .map((tip) => ({
      title: cleanText(tip.title, 100),
      detail: cleanText(tip.detail, 360),
    }))
    .filter((tip) => tip.title && tip.detail);

  if (tips.length === 0) {
    throw new Error('Could not generate saving tips.');
  }

  return { tips };
}

export async function handleDraftComplaint(body: unknown): Promise<DraftComplaintResponse> {
  const req = validateDraftComplaintRequest(body);
  const ai = getGeminiClient();

  const interaction = await callWithRetry(() =>
    ai.interactions.create({
      model: GEMINI_MODEL,
      system_instruction: COMPLAINT_WRITER_SYSTEM_INSTRUCTION,
      input: JSON.stringify({
        language: req.language,
        senderDetails: {
          name: req.senderName || req.bill.consumerName || null,
          phone: req.senderPhone || null,
          address: req.senderAddress || null,
        },
        billFacts: {
          company: req.bill.company,
          billingMonth: req.bill.billingMonth,
          consumerName: req.bill.consumerName,
          referenceNumber: req.bill.referenceNumber,
          readingDate: req.bill.readingDate,
          previousReading: req.bill.previousReading,
          presentReading: req.bill.presentReading,
          units: req.bill.units,
          amountPayableWithinDueDate: req.bill.amountPayableWithinDueDate,
          dueDate: req.bill.dueDate,
          charges: req.bill.charges.map((c) => ({ label: c.label, amount: c.amount })),
        },
        problemDescription: req.problemDescription,
      }),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: COMPLAINT_WRITER_SCHEMA,
      },
      store: false,
    })
  );

  const parsed = parseJsonResponse<{
    subject?: string;
    letter?: string;
    missingFields?: string[];
  }>(interaction.output_text, 'Could not draft the complaint letter. Please try again.');

  const subject = cleanText(parsed.subject, 200);
  const letter = cleanText(parsed.letter, 6000);

  if (!letter) {
    throw new Error('The AI did not return a complaint letter draft.');
  }

  const missingFields = Array.isArray(parsed.missingFields)
    ? parsed.missingFields
        .filter((f): f is string => typeof f === 'string')
        .map((f) => cleanText(f, 80))
        .filter(Boolean)
        .slice(0, 15)
    : [];

  return {
    subject:
      subject ||
      (req.language === 'ur' ? 'بجلی بل سے متعلق شکایت' : 'Formal Complaint Regarding Electricity Bill'),
    letter,
    missingFields,
  };
}
