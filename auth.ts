import NextAuth from "next-auth";
import Cognito from "next-auth/providers/cognito";

// Auth.js v5 + Cognito (aws/docs/auth/authjs-v5-cognito.md).
// AUTH_COGNITO_ID / AUTH_COGNITO_SECRET / AUTH_COGNITO_ISSUER are picked up by env
// inference; AUTH_TRUST_HOST=true is required behind CloudFront/ALB.
//
// AUTH_DISABLED=1 turns auth off for local dev (no Cognito needed). It is ignored
// when NODE_ENV=production so a stray env var can never open the deployed app.
export const authDisabled =
  process.env.AUTH_DISABLED === "1" && process.env.NODE_ENV !== "production";

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: authDisabled ? [] : [Cognito],
  session: { strategy: "jwt" },
  callbacks: {
    jwt({ token, profile }) {
      // Map Cognito groups to a role claim (spec §3: schema-ready for future admin;
      // v1 only uses authenticated access).
      if (profile) {
        const groups = profile["cognito:groups"];
        token.role = Array.isArray(groups) && groups.includes("admin") ? "admin" : "user";
      }
      return token;
    },
    session({ session, token }) {
      if (typeof token.role === "string") {
        session.user.role = token.role;
      }
      return session;
    },
    authorized({ auth }) {
      // Used by the proxy (middleware): any signed-in user may access the app.
      return !!auth?.user;
    },
  },
});
