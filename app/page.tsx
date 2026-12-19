import Link from "next/link";
import AppHeader from "./components/app-header";
import { ArrowRightIcon, ChatIcon, DocumentIcon, ImageIcon, MicIcon } from "./components/icons";
import { textModelsAllowed } from "@/lib/config";

export const dynamic = "force-dynamic";

const MODES = [
  {
    href: "/voice",
    title: "Voice conversation",
    description:
      "Talk naturally in real time with Amazon Nova 2.5 Sonic. Interrupt any time; transcripts appear as you speak.",
    tags: ["Real-time", "Barge-in", "Live transcript"],
    Icon: MicIcon,
  },
  {
    href: "/text",
    title: "Text chat",
    description:
      "Streaming chat with frontier models on Amazon Bedrock. Switch models from the toolbar.",
    tags: ["Streaming", `${textModelsAllowed.length} models`, "Converse API"],
    Icon: ChatIcon,
  },
  {
    href: "/vision",
    title: "Image reasoning",
    description:
      "Show the model up to five images and ask about them — read text, explain charts, compare scenes.",
    tags: ["Multi-image", "Drag, drop & paste", "Reply metrics"],
    Icon: ImageIcon,
  },
  {
    href: "/documents",
    title: "Document chat",
    description:
      "Attach up to five documents — PDF, Word, Excel, CSV, HTML or text — and ask questions about them.",
    tags: ["PDF & Office", "Drag & drop", "Reply metrics"],
    Icon: DocumentIcon,
  },
  {
    href: "/mantle",
    title: "OpenAI-compatible chat",
    description:
      "The same chat over Bedrock Mantle's OpenAI Responses API, using the official OpenAI SDK.",
    tags: ["Bedrock Mantle", "Responses API", "OpenAI SDK"],
    Icon: ChatIcon,
  },
];

export default function Home() {
  return (
    <>
      <AppHeader />

      <section className="glow-hero border-b border-line">
        <div className="mx-auto max-w-[1120px] px-6 pt-16 pb-14">
          <span className="mb-4 inline-block rounded-full bg-accent-soft px-3 py-1 text-[13px] font-semibold tracking-[0.08em] text-accent uppercase">
            Internal assistant
          </span>
          <h1 className="mb-3.5 text-[clamp(28px,4.4vw,44px)] leading-[1.18] font-bold tracking-tight text-ink">
            Talk or type with your AI assistant
          </h1>
          <p className="max-w-[680px] text-[17.5px]">
            Real-time voice with Amazon Nova 2.5 Sonic, streaming text chat, and image reasoning
            across Bedrock frontier models. Nothing you say or type is stored.
          </p>
        </div>
      </section>

      <main className="mx-auto max-w-[1120px] px-6 pt-12 pb-18">
        <h2 className="mb-1.5 text-[22px] font-semibold tracking-tight text-ink">Choose a mode</h2>
        <p className="mb-6 text-muted">Pick one to start a session.</p>

        <div className="grid gap-4.5 md:grid-cols-2 lg:grid-cols-3">
          {MODES.map(({ href, title, description, tags, Icon }) => (
            <Link
              key={href}
              href={href}
              className="group glow-card flex flex-col gap-4 rounded-2xl border border-line p-7 transition duration-200 hover:-translate-y-0.5 hover:border-accent hover:shadow-card"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-[20px] text-accent">
                <Icon />
              </span>
              <div>
                <h3 className="mb-1 text-[19px] font-semibold text-ink">{title}</h3>
                <p className="text-[15px] text-muted">{description}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {tags.map((t) => (
                  <span
                    key={t}
                    className="rounded-full border border-line bg-bg-alt px-2.5 text-[12.5px] text-body"
                  >
                    {t}
                  </span>
                ))}
              </div>
              <span className="mt-auto flex items-center gap-1.5 text-sm font-semibold text-accent">
                Start
                <ArrowRightIcon className="transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </div>
      </main>
    </>
  );
}
