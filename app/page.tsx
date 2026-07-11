import Link from "next/link";
import { auth, signOut } from "@/auth";

export const dynamic = "force-dynamic";

export default async function Home() {
  const session = await auth();

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 p-8">
      <h1 className="text-3xl font-semibold">AI Assistant</h1>
      {session?.user && (
        <p className="text-sm opacity-70">
          Signed in as {session.user.email ?? session.user.name}
        </p>
      )}
      <p className="text-sm opacity-70">Choose a mode to start a session.</p>
      <div className="flex gap-4">
        <Link
          href="/voice"
          className="rounded-lg border px-6 py-3 font-medium hover:bg-foreground/5"
        >
          Voice
        </Link>
        <Link
          href="/text"
          className="rounded-lg border px-6 py-3 font-medium hover:bg-foreground/5"
        >
          Text
        </Link>
      </div>
      {session?.user && (
        <form
          action={async () => {
            "use server";
            await signOut();
          }}
        >
          <button className="text-sm underline opacity-70 hover:opacity-100">
            Sign out
          </button>
        </form>
      )}
    </main>
  );
}
