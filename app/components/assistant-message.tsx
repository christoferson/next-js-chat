import CopyButton from "./copy-button";
import { SparkIcon, WrenchIcon } from "./icons";
import MarkdownMessage from "./markdown";
import type { ReplyMetrics, ToolCallView } from "./use-chat-stream";

// One collapsible chip per tool the model called; expands to the raw input/result JSON.
function ToolCalls({ calls }: { calls: ToolCallView[] }) {
  return (
    <div className="mb-2 flex flex-col gap-1.5">
      {calls.map((call, i) => (
        <details
          key={i}
          className={`group rounded-lg border text-xs ${
            call.error ? "border-danger/30 bg-danger-soft" : "border-line bg-bg-alt"
          }`}
        >
          <summary className="flex cursor-pointer list-none items-center gap-1.5 px-2.5 py-1.5 text-muted select-none hover:text-ink">
            <WrenchIcon className={`text-[12px] ${call.error ? "text-danger" : "text-accent"}`} />
            <span>{call.error ? "Tool failed:" : "Used tool"}</span>
            <code className="font-mono text-ink">{call.name}</code>
            <span className="ml-auto opacity-60 group-open:rotate-90">›</span>
          </summary>
          <div className="space-y-1.5 border-t border-line px-2.5 py-2 font-mono text-[11px] leading-relaxed break-all text-body">
            <p>
              <span className="text-muted">input </span>
              {JSON.stringify(call.input)}
            </p>
            <p>
              <span className="text-muted">result </span>
              {JSON.stringify(call.result)}
            </p>
          </div>
        </details>
      ))}
    </div>
  );
}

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
  toolCalls,
  showMetrics = false,
}: {
  content: string;
  streaming: boolean;
  metrics?: ReplyMetrics;
  toolCalls?: ToolCallView[];
  showMetrics?: boolean;
}) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 flex h-7 w-7 flex-none items-center justify-center rounded-lg bg-accent-soft text-[13px] text-accent">
        <SparkIcon />
      </span>
      <div className="min-w-0 flex-1 pt-0.5 text-body">
        {toolCalls && toolCalls.length > 0 && <ToolCalls calls={toolCalls} />}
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
