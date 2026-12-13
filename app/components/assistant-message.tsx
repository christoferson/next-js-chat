import CopyButton from "./copy-button";
import { SparkIcon } from "./icons";
import MarkdownMessage from "./markdown";
import type { ReplyMetrics } from "./use-chat-stream";

function formatMetrics(m: ReplyMetrics): string {
  const parts = [m.model];
  if (m.inputTokens !== undefined) parts.push(`${m.inputTokens.toLocaleString()} in`);
  if (m.outputTokens !== undefined) parts.push(`${m.outputTokens.toLocaleString()} out`);
  if (m.latencyMs !== undefined) parts.push(`${(m.latencyMs / 1000).toFixed(1)} s`);
  return parts.join(" · ");
}

// One assistant turn: markdown body, typing dots while empty, then copy (+ metrics).
export default function AssistantMessage({
  content,
  streaming,
  metrics,
  showMetrics = false,
}: {
  content: string;
  streaming: boolean;
  metrics?: ReplyMetrics;
  showMetrics?: boolean;
}) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 flex h-7 w-7 flex-none items-center justify-center rounded-lg bg-accent-soft text-[13px] text-accent">
        <SparkIcon />
      </span>
      <div className="min-w-0 flex-1 pt-0.5 text-body">
        {content ? (
          <>
            <MarkdownMessage>{content}</MarkdownMessage>
            {!streaming && (
              <div className="mt-1.5 -ml-1.5 flex items-center gap-2">
                <CopyButton text={content} />
                {showMetrics && metrics && (
                  <span className="text-xs text-muted tabular-nums" title="Model · input tokens · output tokens · response time">
                    {formatMetrics(metrics)}
                  </span>
                )}
              </div>
            )}
          </>
        ) : (
          streaming && (
            <span className="inline-flex gap-1 py-2" aria-label="Thinking">
              {[0, 1, 2].map((d) => (
                <span
                  key={d}
                  className="typing-dot h-1.5 w-1.5 rounded-full bg-accent"
                  style={{ animationDelay: `${d * 0.15}s` }}
                />
              ))}
            </span>
          )
        )}
      </div>
    </div>
  );
}
