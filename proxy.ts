// Next.js 16 proxy (formerly middleware). Gates every route through Auth.js
// (`authorized` callback in auth.ts) except: auth endpoints themselves, the
// unauthenticated ALB health check, and static assets. /ws/voice never reaches
// this (WebSocket upgrades bypass the proxy) — it is gated in server.js.
export { auth as proxy } from "@/auth";

export const config = {
  matcher: [
    "/((?!api/auth|api/health|_next/static|_next/image|audio-worklet|favicon.ico).*)",
  ],
};
