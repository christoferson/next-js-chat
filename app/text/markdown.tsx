import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

// Renders assistant replies as GitHub-flavored markdown (aws/docs/nextjs/react-markdown.md).
// Raw HTML stays escaped (no rehype-raw) since model output is untrusted.
// Element styles live under .markdown in app/globals.css.

const components: Components = {
  a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" />,
  // Wide tables scroll inside the message instead of stretching the layout.
  table: ({ node: _node, ...props }) => (
    <div className="table-wrap">
      <table {...props} />
    </div>
  ),
};

export default function MarkdownMessage({ children }: { children: string }) {
  return (
    <div className="markdown">
      <Markdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </Markdown>
    </div>
  );
}
