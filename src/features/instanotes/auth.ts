import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";

import { INSTANOTES } from "./config";

export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Api-Key",
};

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: CORS_HEADERS });
}

// Every InstaNotes route except /health needs the X-Api-Key header.
export function unauthorized(request: Request): NextResponse | null {
  const expected = INSTANOTES.apiKey;
  if (!expected) return json({ error: "Server has no INSTANOTES_API_KEY configured." }, 503);
  const given = request.headers.get("x-api-key") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return json({ error: "Invalid API key." }, 401);
  return null;
}
