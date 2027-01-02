/** Sample data for the pages shown in the interactor, recorded by docs/testing/interactor_samples.py. */

export interface Screen {
  group: string;
  name: string;
  path: string;
  replies: Record<string, string>;
}

type Body = [status: number, type: string, text: string, binary?: 1];

export interface Samples {
  recordedAt: number;
  screens: Screen[];
  bodies: Record<string, Body>;
  images: Record<string, string>;
}

// The steps after the first form, which the recorder doesn't submit.
const STEPS: Record<string, object> = {
  "/auth/signup/code": { email: "you@company.com", expiresInSec: 600, resendInSec: 60 },
  "/auth/signup/verify": { email: "you@company.com", verified: true },
  "/auth/password/forgot": { message: "If an account exists, we sent a code.", expiresInSec: 600 },
  "/auth/password/reset": { ok: true },
};

const json = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Moves recorded dates forward, so "2h left" still says that next month. */
function shiftDates(text: string, by: number) {
  const days = Math.round(by / 864e5) * 864e5;
  return text.replace(/"(\d{4}-\d\d-\d\d)(T\d\d:\d\d[^"]*)?"/g, (whole, day: string, time?: string) => {
    const at = Date.parse(day + (time ?? ""));
    if (Number.isNaN(at)) return whole;
    const moved = new Date(at + (time ? by : days)).toISOString();
    return `"${time ? moved : moved.slice(0, 10)}"`;
  });
}

export const signedOut = (screen: Screen) => screen.group === "Sign in" || screen.group === "Public";

/** Photos are addresses inside the data. Point them at the recorded copies. */
function localPhotos(text: string, images: Samples["images"]) {
  return Object.entries(images).reduce(
    (out, [path, copy]) => out.replaceAll(`"${path.replace("/api/v1", "")}"`, `"${location.origin}${copy}"`), text);
}

/** Answers a page's API call. Nothing reaches the server, so nothing real is read or changed. */
export function answer(samples: Samples, screen: Screen | undefined, method: string, url: URL): Response {
  const call = `${method} ${url.pathname}${url.search}`;
  const loose = `${method} ${url.pathname}`;
  const find = (s: Screen) => s.replies[call] ?? Object.entries(s.replies).find(([k]) => k.split("?")[0] === loose)?.[1];
  let key = screen && find(screen);
  if (!key && !(screen && signedOut(screen))) key = samples.screens.filter((s) => !signedOut(s)).map(find).find(Boolean);
  if (key) {
    const [status, type, text, binary] = samples.bodies[key];
    const body = binary
      ? Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
      : type.includes("json") ? localPhotos(shiftDates(text, Date.now() - samples.recordedAt), samples.images) : text;
    return new Response(status === 204 ? null : body, { status, headers: { "Content-Type": type } });
  }
  const step = STEPS[url.pathname.replace("/api/v1", "")];
  if (method === "POST" && step) return json(200, step);
  if (method !== "GET") return json(503, { detail: "This is a sample page, so nothing is saved." });
  return screen && signedOut(screen) ? json(401, { detail: "Sign in first." }) : json(404, { detail: "No sample data for this." });
}
