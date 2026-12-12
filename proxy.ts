// Next.js 16 proxy (formerly middleware). Gates every route through Auth.js
// (`authorized` callback in auth.ts) except: auth endpoints themselves, the
// unauthenticated ALB health check, and static assets. /ws/voice never reaches
// this (WebSocket upgrades bypass the proxy) — it is gated in server.js.
// With AUTH_DISABLED=1 (dev only, see auth.ts) every request passes through.
import { NextResponse } from "next/server";
import { auth, authDisabled } from "@/auth";

export const proxy = authDisabled ? () => NextResponse.next() : auth;

export const config = {
  matcher: [
    "/((?!api/auth|api/health|_next/static|_next/image|audio-worklet|favicon.ico).*)",
  ],
};
