// Document limits shared by the documents page (validation before upload) and /api/chat
// (re-validation). Values per aws/docs/bedrock-runtime/document-input.md.

export const DOCUMENT_FORMATS = ["pdf", "csv", "doc", "docx", "xls", "xlsx", "html", "txt", "md"] as const;
export type DocumentFormat = (typeof DOCUMENT_FORMATS)[number];

// Converse: at most 5 documents per request; every document is resent each turn.
export const MAX_DOCUMENTS_PER_SESSION = 5;

// 4.5 MB per document. 5 x 4.5 MB base64 = 30 MB JSON, under the 32mb proxy body limit.
export const MAX_DOCUMENT_BYTES = 4_500_000;

export interface DocumentPayload {
  format: DocumentFormat;
  name: string; // Converse-safe name (see documentName)
  data: string; // base64, no data: prefix
}

export function isDocumentFormat(value: unknown): value is DocumentFormat {
  return typeof value === "string" && (DOCUMENT_FORMATS as readonly string[]).includes(value);
}

// Format from the file extension ("htm" counts as html); null = unsupported.
export function documentFormatFromFileName(fileName: string): DocumentFormat | null {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  const format = ext === "htm" ? "html" : ext;
  return isDocumentFormat(format) ? format : null;
}

// Converse names allow only alphanumerics, single whitespace, hyphens, parentheses and
// square brackets, 1-200 chars. ASCII only: "alphanumeric" isn't defined further, so
// non-ASCII names (e.g. Japanese) are replaced to be safe.
const NAME_PATTERN = /^(?:[A-Za-z0-9\-()[\]]| (?! ))+$/;

export function isValidDocumentName(name: unknown): name is string {
  return typeof name === "string" && name.length >= 1 && name.length <= 200 && NAME_PATTERN.test(name);
}

// File name -> Converse-safe name: drop the extension, replace other characters with spaces.
export function documentName(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, "");
  const cleaned = base
    .replace(/[^A-Za-z0-9\-()[\]\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200)
    .trim();
  return cleaned || "Document";
}
