import React from "react";
import { Check, Copy } from "lucide-react";

export default function MarkdownView({
  content,
  className = "",
}: {
  content: string;
  className?: string;
}) {
  const [copiedIdx, setCopiedIdx] = React.useState<number | null>(null);

  if (!content) return null;

  const handleCopy = (text: string, idx: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 2000);
  };

  // Split content by code blocks ```...```
  const parts = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className={`space-y-2 text-sm leading-relaxed text-bone ${className}`}>
      {parts.map((part, index) => {
        if (part.startsWith("```") && part.endsWith("```")) {
          const firstLineEnd = part.indexOf("\n");
          const lang = firstLineEnd !== -1 ? part.slice(3, firstLineEnd).trim() : "";
          const code = firstLineEnd !== -1 ? part.slice(firstLineEnd + 1, -3) : part.slice(3, -3);

          return (
            <div
              key={index}
              className="relative my-2.5 overflow-hidden rounded-[2px] border border-hairline bg-surface text-bone font-mono text-xs"
            >
              <div className="flex items-center justify-between border-b border-hairline bg-raised px-3 py-1 font-mono text-[10px] uppercase tracking-[0.06em] text-secondary">
                <span className="font-bold text-bone">
                  {lang || "RAW"}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(code, index)}
                  className="flex items-center gap-1 rounded-[2px] px-1.5 py-0.5 text-secondary hover:text-bone hover:bg-surface cursor-pointer transition duration-120"
                >
                  {copiedIdx === index ? (
                    <>
                      <Check size={11} className="text-[#0A84FF]" />
                      <span className="text-[#0A84FF]">[COPIED]</span>
                    </>
                  ) : (
                    <>
                      <Copy size={11} />
                      <span>[COPY]</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="overflow-x-auto p-3 leading-normal text-bone">
                <code>{code}</code>
              </pre>
            </div>
          );
        }

        const lines = part.split("\n");
        return (
          <div key={index} className="space-y-1.5 font-sans">
            {lines.map((line, lIdx) => {
              const trimmed = line.trim();
              if (!trimmed) return <div key={lIdx} className="h-1" />;

              // Blockquote
              if (trimmed.startsWith("> ")) {
                return (
                  <blockquote
                    key={lIdx}
                    className="border-l-2 border-hairline pl-3 font-mono text-xs text-secondary my-1.5"
                  >
                    {renderInline(trimmed.slice(2))}
                  </blockquote>
                );
              }

              // Bullet list
              if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
                return (
                  <div key={lIdx} className="flex items-start gap-2 pl-2">
                    <span className="mt-2 h-1 w-1 rounded-full bg-dimmed shrink-0" />
                    <span>{renderInline(trimmed.slice(2))}</span>
                  </div>
                );
              }

              // Numbered list
              const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
              if (numMatch) {
                return (
                  <div key={lIdx} className="flex items-start gap-2 pl-2">
                    <span className="font-mono text-xs text-dimmed shrink-0">
                      {numMatch[1]}.
                    </span>
                    <span>{renderInline(numMatch[2])}</span>
                  </div>
                );
              }

              return <p key={lIdx}>{renderInline(line)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}

function renderInline(text: string): React.ReactNode {
  const regex = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g;
  const parts = text.split(regex);

  return parts.map((seg, i) => {
    if (seg.startsWith("`") && seg.endsWith("`")) {
      return (
        <code
          key={i}
          className="rounded-[2px] bg-raised px-1 py-0.2 font-mono text-[11px] text-bone border border-hairline"
        >
          {seg.slice(1, -1)}
        </code>
      );
    }
    if (seg.startsWith("**") && seg.endsWith("**")) {
      return (
        <strong key={i} className="font-bold text-bone">
          {seg.slice(2, -2)}
        </strong>
      );
    }
    const linkMatch = seg.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      return (
        <a
          key={i}
          href={linkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-[#0A84FF] hover:underline"
        >
          {linkMatch[1]}
        </a>
      );
    }
    return seg;
  });
}
