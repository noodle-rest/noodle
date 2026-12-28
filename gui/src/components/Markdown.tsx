import Markdown, { type Components } from "react-markdown"
import remarkGfm from "remark-gfm"

const COMPONENTS: Components = {
  // A link would open its page in place of the app.
  a: ({ href, children }) => (
    <span className="link" title={href}>
      {children}
    </span>
  ),
  // Opening a collection must not load anything from another server.
  img: ({ alt }) => alt,
}

/** A text with Markdown, without its HTML. */
export default function FormattedMarkdown({ text }: { text: string }) {
  return (
    <Markdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
      {text}
    </Markdown>
  )
}
