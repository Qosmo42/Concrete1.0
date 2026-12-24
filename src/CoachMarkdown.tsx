import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export function CoachMarkdown({ text }: { text: string }) {
  return (
    <div className="coach-md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          table: ({ children }) => (
            <div className="md-table-wrap">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
