import Link from "next/link";
import { auth, signOut } from "@/auth";
import { LogOutIcon, SparkIcon } from "./icons";
import ThemeToggle from "./theme-toggle";

// Sticky, blurred top bar shared by every page. `here` is the breadcrumb leaf.
export default async function AppHeader({ here }: { here?: string }) {
  const session = await auth();
  const user = session?.user?.email ?? session?.user?.name;

  return (
    <header className="sticky top-0 z-20 border-b border-line bg-top backdrop-blur-md">
      <div className="mx-auto flex h-15 max-w-[1120px] items-center justify-between gap-4 px-6">
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2.5 text-sm">
          <Link href="/" className="flex items-center gap-2.5 font-semibold whitespace-nowrap text-ink">
            <span className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-accent-soft text-[15px] text-accent">
              <SparkIcon />
            </span>
            AI Assistant
          </Link>
          {here && (
            <>
              <span className="text-muted opacity-50">/</span>
              <span className="truncate text-ink">{here}</span>
            </>
          )}
        </nav>

        <div className="flex items-center gap-3">
          {user && <span className="hidden text-sm text-muted sm:inline">{user}</span>}
          <ThemeToggle />
          {user && (
            <form
              action={async () => {
                "use server";
                await signOut();
              }}
            >
              <button
                type="submit"
                title="Sign out"
                aria-label="Sign out"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-card text-[14px] text-muted hover:text-ink"
              >
                <LogOutIcon />
              </button>
            </form>
          )}
        </div>
      </div>
    </header>
  );
}
