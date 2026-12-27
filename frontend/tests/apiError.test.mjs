import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiError, apiError } from "../lib/apiError.ts";

test("keeps the shared field, status and code but drops other response data", () => {
  const fields = [{ field: "quantity", message: "Must be positive" }];
  const err = apiError({ code: "validation.failed", detail: "Fix quantity", fields, extra: "private" }, 422);
  assert.ok(err instanceof ApiError);
  assert.equal(err.status, 422);
  assert.equal(err.code, "validation.failed");
  assert.equal(err.message, "Fix quantity");
  assert.deepEqual(err.fields, fields);
  assert.ok(!("extra" in err));
});

test("preserves public client type and legacy validation details", () => {
  class PublicError extends ApiError {}
  const err = apiError({ detail: [{ loc: ["body", "email"], msg: "Value error, Required" }] }, 422, PublicError);
  assert.ok(err instanceof PublicError);
  assert.equal(err.message, "email: Required");
});

test("keeps credit and verification failures distinct", () => {
  assert.equal(apiError({ code: "credits.insufficient", detail: "Top up" }, 402).code, "credits.insufficient");
  assert.equal(apiError({ code: "auth.forbidden", detail: "Get verified" }, 403).message, "Get verified");
});

test("ignores server internals and handles unstructured responses", () => {
  assert.doesNotMatch(apiError({ detail: "private trace" }, 500).message, /private/);
  assert.match(apiError(null, 429).message, /Too many/);
  assert.match(apiError({ detail: [null] }, 400).message, /400/);
});
