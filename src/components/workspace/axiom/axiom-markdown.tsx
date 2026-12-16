import type { ReactNode } from "react";

function inline(text: string, keyBase: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern =
    /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = pattern.exec(text))) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];
    const key = `${keyBase}-${index++}`;
    if (token.startsWith("**"))
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    else if (token.startsWith("`"))
      nodes.push(<code key={key}>{token.slice(1, -1)}</code>);
    else if (token.startsWith("[")) {
      const split = token.indexOf("](");
      nodes.push(
        <a
          key={key}
          href={token.slice(split + 2, -1)}
          target="_blank"
          rel="noreferrer noopener"
        >
          {token.slice(1, split)}
        </a>,
      );
    } else nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    last = match.index + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

export function AxiomMarkdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let ul: string[] = [];
  let ol: string[] = [];
  let quote: string[] = [];
  let table: string[][] = [];
  let code: string[] | null = null;

  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push(
      <p key={`p-${blocks.length}`}>
        {inline(paragraph.join(" "), `p-${blocks.length}`)}
      </p>,
    );
    paragraph = [];
  };
  const flushUl = () => {
    if (!ul.length) return;
    blocks.push(
      <ul key={`ul-${blocks.length}`}>
        {ul.map((item, i) => (
          <li key={i}>{inline(item, `ul-${blocks.length}-${i}`)}</li>
        ))}
      </ul>,
    );
    ul = [];
  };
  const flushOl = () => {
    if (!ol.length) return;
    blocks.push(
      <ol key={`ol-${blocks.length}`}>
        {ol.map((item, i) => (
          <li key={i}>{inline(item, `ol-${blocks.length}-${i}`)}</li>
        ))}
      </ol>,
    );
    ol = [];
  };
  const flushQuote = () => {
    if (!quote.length) return;
    blocks.push(
      <blockquote key={`bq-${blocks.length}`}>
        {inline(quote.join(" "), `bq-${blocks.length}`)}
      </blockquote>,
    );
    quote = [];
  };
  const flushTable = () => {
    if (table.length < 2) {
      if (table.length === 1) paragraph.push(table[0].join(" | "));
      table = [];
      return;
    }
    const [head, ...rest] = table;
    const bodyRows = rest.filter(
      (row) => !row.every((cell) => /^:?-{2,}:?$/.test(cell)),
    );
    blocks.push(
      <div className="ax-table-wrap" key={`tbl-${blocks.length}`}>
        <table className="ax-table">
          <thead>
            <tr>
              {head.map((cell, i) => (
                <th key={i}>{inline(cell, `th-${blocks.length}-${i}`)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bodyRows.map((row, rIdx) => (
              <tr key={rIdx}>
                {row.map((cell, cIdx) => (
                  <td key={cIdx}>
                    {inline(cell, `td-${blocks.length}-${rIdx}-${cIdx}`)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>,
    );
    table = [];
  };
  const flushAll = () => {
    flushParagraph();
    flushUl();
    flushOl();
    flushQuote();
    flushTable();
  };

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      if (code) {
        blocks.push(
          <pre key={`pre-${blocks.length}`}>
            <code>{code.join("\n")}</code>
          </pre>,
        );
        code = null;
      } else {
        flushAll();
        code = [];
      }
      continue;
    }
    if (code) {
      code.push(line);
      continue;
    }
    if (/^\s*[-*_]{3,}\s*$/.test(line)) {
      flushAll();
      blocks.push(<hr key={`hr-${blocks.length}`} />);
      continue;
    }
    if (/^\s*\|.+\|\s*$/.test(line)) {
      flushParagraph();
      flushUl();
      flushOl();
      flushQuote();
      table.push(parseTableRow(line));
      continue;
    } else if (table.length) {
      flushTable();
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      flushAll();
      const level = heading[1].length;
      const content = inline(heading[2], `h-${blocks.length}`);
      blocks.push(
        level <= 2 ? (
          <h3 key={`h-${blocks.length}`}>{content}</h3>
        ) : (
          <h4 key={`h-${blocks.length}`}>{content}</h4>
        ),
      );
      continue;
    }
    const quoteMatch = /^\s*>\s?(.*)$/.exec(line);
    if (quoteMatch) {
      flushParagraph();
      flushUl();
      flushOl();
      quote.push(quoteMatch[1]);
      continue;
    }
    const ulMatch = /^\s*[-*•]\s+(.*)$/.exec(line);
    if (ulMatch) {
      flushParagraph();
      flushOl();
      flushQuote();
      ul.push(ulMatch[1]);
      continue;
    }
    const olMatch = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (olMatch) {
      flushParagraph();
      flushUl();
      flushQuote();
      ol.push(olMatch[1]);
      continue;
    }
    if (!line.trim()) {
      flushAll();
      continue;
    }
    flushUl();
    flushOl();
    flushQuote();
    paragraph.push(line.trim());
  }

  if (code) {
    blocks.push(
      <pre key={`pre-${blocks.length}`}>
        <code>{code.join("\n")}</code>
      </pre>,
    );
  }
  flushAll();
  return <div className="ax-markdown">{blocks}</div>;
}
