# react-markdown 10.1.0 + remark-gfm 4.0.1

Source: https://github.com/remarkjs/react-markdown/blob/main/readme.md (fetched 2026-12-13);
remark-gfm usage from the same readme. Versions from `npm view` on 2026-12-13.

## Usage
```tsx
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

<Markdown remarkPlugins={[remarkGfm]}>{markdown}</Markdown>
```
Plugin options: `remarkPlugins={[[remarkGfm, { singleTilde: false }]]}`.

## Props (v10)
`children` (string), `components` (tag name → component), `remarkPlugins`,
`rehypePlugins`, `remarkRehypeOptions`, `allowedElements` / `disallowedElements`
(mutually exclusive), `allowElement`, `unwrapDisallowed`, `skipHtml` (default false),
`urlTransform` (default `defaultUrlTransform`).
- **No `className` prop** in v10 — wrap in a `<div className=...>` to style.
- `MarkdownHooks` variant adds `fallback` (async plugins); not needed here.

## Security
- "Use of react-markdown is secure by default." Raw HTML in markdown is escaped/ignored
  unless `rehype-raw` is added — do NOT add it (model output is untrusted).
- An insecure `urlTransform` or custom components can introduce XSS; keep the default
  `urlTransform` (strips `javascript:` etc.).

## Packaging
ESM only; Node 16+; modern browsers.

## Our usage (app/components/markdown.tsx)
Assistant messages only (user text stays plain). GFM for tables / strikethrough / task
lists. Links open in a new tab with `rel="noopener noreferrer"`. Styling via the
`.markdown` rules in app/globals.css (theme variables, light + dark).
