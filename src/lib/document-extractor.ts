import path from "path";
import { inspectCsvText, parseCsvWithMapping } from "./csv-parser";
import { convertXlsxBufferToCsv } from "./xlsx-parser";
import { isValidIsoDate } from "./transactions-engine";
import type { DocumentStatus, TransactionInput } from "./types";

export interface DocumentExtractionResult {
  status: DocumentStatus;
  transactions: TransactionInput[];
  skippedCount: number;
  note?: string;
}

interface GeminiExtractedItem {
  confident?: boolean;
  merchant?: string | null;
  date?: string | null;
  amount?: number | null;
  type?: string | null;
  category?: string | null;
  account?: string | null;
  isReceiptOrInvoice?: boolean;
  reason?: string | null;
}

const GEMINI_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

function inferMimeType(filename: string, providedMime: string): string {
  if (providedMime && providedMime !== "application/octet-stream") {
    return providedMime.toLowerCase();
  }
  const ext = path.extname(filename).toLowerCase();
  switch (ext) {
    case ".csv":
      return "text/csv";
    case ".xlsx":
    case ".xls":
      return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    case ".pdf":
      return "application/pdf";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    default:
      return "application/octet-stream";
  }
}

export async function extractTransactionsFromDocument(params: {
  filename: string;
  mimeType: string;
  bytes: Buffer;
  knownCategories: string[];
  source: "document" | "google-drive";
  defaultAccount?: string;
  extraTags?: string[];
}): Promise<DocumentExtractionResult> {
  const mime = inferMimeType(params.filename, params.mimeType);
  const ext = path.extname(params.filename).toLowerCase();

  // 1. Deterministic CSV parsing
  if (ext === ".csv" || mime === "text/csv") {
    const text = params.bytes.toString("utf-8");
    const inspection = inspectCsvText(text);
    if (inspection.needsManualMapping || inspection.totalRows === 0) {
      return {
        status: "review",
        transactions: [],
        skippedCount: inspection.totalRows,
        note:
          inspection.ambiguousReasons.join(" ") ||
          "CSV columns require manual review.",
      };
    }
    const parsed = parseCsvWithMapping({
      csvText: text,
      mapping: inspection.mapping,
      knownCategories: params.knownCategories,
      defaultAccount: params.defaultAccount ?? "Imported account",
      source: params.source === "google-drive" ? "google-drive" : "csv",
      extraTags: params.extraTags,
    });
    return {
      status: parsed.transactions.length > 0 ? "stored" : "review",
      transactions: parsed.transactions,
      skippedCount: parsed.skippedCount,
      note:
        parsed.transactions.length === 0
          ? "No valid rows could be extracted from CSV."
          : undefined,
    };
  }

  // 2. Deterministic XLSX spreadsheet parsing
  if (
    ext === ".xlsx" ||
    mime.includes("spreadsheetml") ||
    mime.includes("excel")
  ) {
    try {
      const csvText = await convertXlsxBufferToCsv(params.bytes);
      const inspection = inspectCsvText(csvText);
      if (inspection.needsManualMapping || inspection.totalRows === 0) {
        return {
          status: "review",
          transactions: [],
          skippedCount: inspection.totalRows,
          note: "Spreadsheet columns are ambiguous; marked for review.",
        };
      }
      const parsed = parseCsvWithMapping({
        csvText,
        mapping: inspection.mapping,
        knownCategories: params.knownCategories,
        defaultAccount: params.defaultAccount ?? "Imported account",
        source: params.source === "google-drive" ? "google-drive" : "csv",
        extraTags: params.extraTags,
      });
      return {
        status: parsed.transactions.length > 0 ? "stored" : "review",
        transactions: parsed.transactions,
        skippedCount: parsed.skippedCount,
      };
    } catch {
      return {
        status: "review",
        transactions: [],
        skippedCount: 0,
        note: "Spreadsheet could not be parsed cleanly; stored for review.",
      };
    }
  }

  // 3. Grounded Gemini 2.5 Flash REST API extraction for receipts, invoices & PDFs
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const normalizedMime = mime === "image/jpg" ? "image/jpeg" : mime;
  if (!apiKey || !GEMINI_MIME_TYPES.has(normalizedMime)) {
    return {
      status: "review",
      transactions: [],
      skippedCount: 0,
      note: !apiKey
        ? "File stored safely. Add GEMINI_API_KEY to enable automatic grounded receipt/PDF extraction."
        : "File stored safely for manual review.",
    };
  }

  try {
    const categoriesCsv = params.knownCategories.join(", ");
    const prompt = [
      "You are a strict financial document extractor for Kasvyn.",
      "Inspect the attached receipt, invoice, or financial document and extract ONLY explicitly printed, clearly legible transaction facts.",
      "NON-NEGOTIABLE GROUNDING RULES:",
      "1. NEVER guess, estimate, or invent a merchant/payee, date, total amount, or transaction type.",
      "2. If merchant, date (YYYY-MM-DD), total amount (> 0), or expense/income type is unclear, illegible, cut off, or missing, set confident=false.",
      `3. For category, choose ONLY from this allowed list when clearly supported: [${categoriesCsv}]. Otherwise output "Needs review".`,
      "4. Output positive numeric total magnitude only (no currency symbols).",
      "5. Set isReceiptOrInvoice=true if this is a receipt or invoice.",
    ].join("\n");

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: prompt },
              {
                inline_data: {
                  mime_type: normalizedMime,
                  data: params.bytes.toString("base64"),
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              items: {
                type: "ARRAY",
                items: {
                  type: "OBJECT",
                  properties: {
                    confident: { type: "BOOLEAN" },
                    merchant: { type: "STRING", nullable: true },
                    date: { type: "STRING", nullable: true },
                    amount: { type: "NUMBER", nullable: true },
                    type: { type: "STRING", nullable: true },
                    category: { type: "STRING", nullable: true },
                    account: { type: "STRING", nullable: true },
                    isReceiptOrInvoice: { type: "BOOLEAN" },
                    reason: { type: "STRING", nullable: true },
                  },
                  required: ["confident"],
                },
              },
            },
            required: ["items"],
          },
        },
      }),
    });

    if (!res.ok) {
      return {
        status: "review",
        transactions: [],
        skippedCount: 0,
        note: "Automated extraction service returned a non-OK response; stored safely for review.",
      };
    }

    const body = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawText = body.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!rawText) {
      return {
        status: "review",
        transactions: [],
        skippedCount: 0,
        note: "Document extraction returned empty output; marked for review.",
      };
    }

    const parsedJson = JSON.parse(rawText) as { items?: GeminiExtractedItem[] };
    const items = Array.isArray(parsedJson.items) ? parsedJson.items : [];
    const knownCatMap = new Map(
      params.knownCategories.map((c) => [c.trim().toLowerCase(), c.trim()])
    );

    const extracted: TransactionInput[] = [];
    let uncertainCount = 0;

    for (const item of items) {
      const merchant =
        typeof item.merchant === "string" ? item.merchant.trim() : "";
      const date = typeof item.date === "string" ? item.date.trim() : "";
      const amount = Number(item.amount);
      const txType =
        item.type === "income" || item.type === "expense" ? item.type : null;

      if (
        !item.confident ||
        !merchant ||
        !isValidIsoDate(date) ||
        !Number.isFinite(amount) ||
        amount <= 0 ||
        !txType
      ) {
        uncertainCount++;
        continue;
      }

      const rawCat =
        typeof item.category === "string" ? item.category.trim() : "";
      const resolvedCategory =
        (rawCat && knownCatMap.get(rawCat.toLowerCase())) || "Needs review";

      const rawAcc =
        typeof item.account === "string" ? item.account.trim() : "";

      extracted.push({
        date,
        merchant,
        amount: Math.round(amount * 100) / 100,
        type: txType,
        category: resolvedCategory,
        account: rawAcc || params.defaultAccount || "Imported account",
        tags: params.extraTags ?? [],
        receipt: item.isReceiptOrInvoice !== false,
        source: params.source,
      });
    }

    if (extracted.length === 0 || uncertainCount > 0) {
      return {
        status: "review",
        transactions: extracted,
        skippedCount: uncertainCount,
        note:
          extracted.length === 0
            ? "Material fields were uncertain; stored for manual review without inventing values."
            : "Some extracted items were uncertain and skipped; marked for review.",
      };
    }

    return {
      status: "stored",
      transactions: extracted,
      skippedCount: 0,
    };
  } catch {
    return {
      status: "review",
      transactions: [],
      skippedCount: 0,
      note: "Automated document extraction encountered an error; file safely stored for review.",
    };
  }
}
