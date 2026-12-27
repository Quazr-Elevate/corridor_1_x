/** One error contract for trader, trade, public and Control Tower requests. */
export interface FieldIssue {
  field: string;
  message: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly fields: FieldIssue[];

  constructor(message: string, status: number, code?: string, fields: FieldIssue[] = []) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

function issues(value: unknown): FieldIssue[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const field = item.field ?? (Array.isArray(item.loc) ? item.loc.at(-1) : undefined);
    const message = item.message ?? item.msg;
    if (typeof message !== "string" || !message.trim()) return [];
    return [{
      field: typeof field === "string" ? field : "",
      message: message.replace(/^Value error, /, ""),
    }];
  });
}

/** Only retain the public error fields. Never display raw gateway or server errors. */
export function apiError(body: unknown, status: number, ErrorType: typeof ApiError = ApiError): ApiError {
  const data = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const code = typeof data.code === "string" ? data.code : undefined;
  if (status >= 500) return new ErrorType("Something went wrong on our side. Please try again.", status, code);
  const fields = issues(data.fields ?? data.detail);
  const summary = fields.map(({ field, message }) => field ? `${field}: ${message}` : message).join(" · ");
  const detail = typeof data.detail === "string" ? data.detail.trim() : "";
  const fallback = status === 429 ? "Too many attempts. Please wait a moment and try again." : `Request failed (${status})`;
  const message = detail || summary || (typeof data.error === "string" && data.error) || fallback;
  return new ErrorType(message, status, code, fields);
}
