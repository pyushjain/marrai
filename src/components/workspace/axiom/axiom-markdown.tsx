"use client";

import { useState, type ReactNode } from "react";

const breaks = /<br\s*\/?>/i;
const bullet = /^(?:•\s*|[-*]\s+)/;
const separator = /^:?-{3,}:?$/;
const metric =
  /^(?:[#%]|[~≈+−-]?\s*\d[\d,]*(?:\.\d+)?\s*(?:%|pp|pts?|[kmhb]|ms|hrs?|days?|x|×)?|[—–-])$/i;
const listItem = /^(\s*)([-*+•]|\d+[.)])\s+(.*)$/;

function inline(text: string, keyBase: string): ReactNode[] {
  const root: ReactNode[] = [];
  const frames: { marker: string; nodes: ReactNode[]; key: string }[] = [];
  const current = () => frames.at(-1)?.nodes ?? root;
  const tokens =
    /\\[\\|`*_~\[\]]|(`+)([^\n]*?)\1(?!`)|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|<br\s*\/?>|\*+|_+|~~/gi;
  let last = 0;
  for (const match of text.matchAll(tokens)) {
    const position = match.index;
    const token = match[0];
    const key = `${keyBase}-${position}`;
    if (position > last) current().push(text.slice(last, position));
    last = position + token.length;
    if (token.startsWith("\\")) current().push(token.slice(1));
    else if (match[1]) current().push(<code key={key}>{match[2]}</code>);
    else if (match[4]) {
      current().push(
        <a key={key} href={match[4]} target="_blank" rel="noopener noreferrer">
          {inline(match[3], key)}
        </a>,
      );
    } else if (breaks.test(token)) current().push(<br key={key} />);
    else {
      let remaining = token;
      const before = text[position - 1];
      const after = text[last];
      const intraword =
        token[0] === "_" && /\w/.test(before ?? "") && /\w/.test(after ?? "");
      if (!intraword && before && !/\s/.test(before)) {
        while (frames.length && remaining.startsWith(frames.at(-1)!.marker)) {
          const { marker, nodes, key: frameKey } = frames.pop()!;
          const Tag =
            marker === "~~" ? "del" : marker.length === 2 ? "strong" : "em";
          current().push(<Tag key={frameKey}>{nodes}</Tag>);
          remaining = remaining.slice(marker.length);
        }
      }
      if (!intraword && after && !/\s/.test(after)) {
        while (remaining) {
          const marker = remaining.slice(0, 2);
          frames.push({ marker, nodes: [], key: `${key}-${remaining.length}` });
          remaining = remaining.slice(marker.length);
        }
      }
      if (remaining) current().push(remaining);
    }
  }
  if (last < text.length) current().push(text.slice(last));
  while (frames.length) {
    const { marker, nodes } = frames.pop()!;
    current().push(marker, ...nodes);
  }
  return root;
}

function parseTableRow(line: string): string[] {
  const cells = [""];
  let endedWithPipe = false;
  for (const [index, token] of [
    ...line.trim().matchAll(/\\.|\||[^\\|]+|\\/g),
  ].entries()) {
    endedWithPipe = token[0] === "|";
    if (endedWithPipe) {
      if (index > 0) cells.push("");
    } else {
      cells[cells.length - 1] += token[0];
    }
  }
  if (endedWithPipe && cells.length > 1) cells.pop();
  return cells.map((cell) => cell.trim().replace(/\\\|/g, "|"));
}

function TableCell({ text }: { text: string }) {
  const lines = text
    .split(breaks)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length > 1 && lines.every((line) => bullet.test(line))) {
    return (
      <ul className="ax-cell-list">
        {lines.map((line, index) => (
          <li key={index}>{inline(line.replace(bullet, ""), String(index))}</li>
        ))}
      </ul>
    );
  }
  return <>{inline(text, "cell")}</>;
}

function MarkdownTable({
  head,
  align,
  rows,
}: {
  head: string[];
  align: string[];
  rows: string[][];
}) {
  const columns = head.map((_, index) => {
    const values = rows.map((row) => row[index]).filter(Boolean);
    const numeric =
      !!values.length &&
      values.every((value) => value.length <= 16 && metric.test(value));
    const rule = align[index];
    return {
      "data-col-kind": numeric ? "metric" : "text",
      "data-align": rule.endsWith(":")
        ? rule.startsWith(":")
          ? "center"
          : "right"
        : rule.startsWith(":")
          ? "left"
          : undefined,
    };
  });
  return (
    <div
      className="ax-table-wrap"
      tabIndex={0}
      role="region"
      aria-label="Scrollable table"
    >
      <table className="ax-table">
        <thead>
          <tr>
            {head.map((cell, index) => (
              <th key={index} scope="col" {...columns[index]}>
                <TableCell text={cell} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {columns.map((column, col) => (
                <td key={col} {...column}>
                  <TableCell text={row[col] ?? ""} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CodeBlock({ code, language }: { code: string; language: string }) {
  const [status, setStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus("Copied");
    } catch {
      setStatus("Copy unavailable");
    }
  }
  return (
    <div className="ax-code-block">
      <div className="ax-code-header">
        <span>{language || "Code"}</span>
        <button
          type="button"
          aria-label="Copy code"
          onClick={() => void copy()}
        >
          Copy
        </button>
        <span role="status">{status}</span>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

function readList(
  lines: string[],
  start: number,
): { node: ReactNode; next: number } {
  const first = listItem.exec(lines[start])!;
  const indent = first[1].length;
  const ordered = /^\d/.test(first[2]);
  const Tag = ordered ? "ol" : "ul";
  const items: { label: string; children: ReactNode[] }[] = [];
  let next = start;
  while (next < lines.length) {
    const match = listItem.exec(lines[next]);
    if (!match || match[1].length < indent) break;
    if (match[1].length > indent) {
      const nested = readList(lines, next);
      items.at(-1)!.children.push(nested.node);
      next = nested.next;
      continue;
    }
    if (/^\d/.test(match[2]) !== ordered) break;
    items.push({ label: match[3], children: [] });
    next++;
    if (!lines[next]?.trim() && listItem.test(lines[next + 1] ?? "")) next++;
  }
  return {
    next,
    node: (
      <Tag
        key={`list-${start}`}
        start={ordered ? Number.parseInt(first[2], 10) : undefined}
      >
        {items.map(({ label, children }, index) => (
          <li key={index}>
            {inline(label, String(index))}
            {children}
          </li>
        ))}
      </Tag>
    ),
  };
}

export function AxiomMarkdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push(<p key={blocks.length}>{inline(paragraph.join(" "), "p")}</p>);
    paragraph = [];
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = /^\s*(`{3,}|~{3,})\s*([^\s`~]*)/.exec(line);
    const heading = /^\s{0,3}(#{1,6})\s+(.+?)\s*$/.exec(line);
    const rule = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line);
    const head = line.includes("|") ? parseTableRow(line) : [];
    const align =
      head.length && lines[i + 1] ? parseTableRow(lines[i + 1]) : [];
    if (fence) {
      flushParagraph();
      const end = new RegExp(`^\\s*${fence[1][0]}{${fence[1].length},}\\s*$`);
      const code: string[] = [];
      while (++i < lines.length && !end.test(lines[i])) code.push(lines[i]);
      blocks.push(
        <CodeBlock
          key={blocks.length}
          code={code.join("\n")}
          language={fence[2]}
        />,
      );
    } else if (
      head.length &&
      head.length === align.length &&
      align.every((cell) => separator.test(cell))
    ) {
      flushParagraph();
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].includes("|"))
        rows.push(parseTableRow(lines[i++]));
      blocks.push(
        <MarkdownTable
          key={blocks.length}
          head={head}
          align={align}
          rows={rows}
        />,
      );
      continue;
    } else if (heading || rule || !line.trim()) {
      flushParagraph();
      if (heading) {
        const level = heading[1].length;
        const Tag = level <= 2 ? "h3" : level === 3 ? "h4" : "h5";
        blocks.push(
          <Tag key={blocks.length}>
            {inline(heading[2].replace(/\s+#+$/, ""), "heading")}
          </Tag>,
        );
      } else if (rule) blocks.push(<hr key={blocks.length} />);
    } else if (listItem.test(line)) {
      flushParagraph();
      const list = readList(lines, i);
      blocks.push(list.node);
      i = list.next;
      continue;
    } else if (/^\s*>/.test(line)) {
      flushParagraph();
      const quote: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i]))
        quote.push(lines[i++].replace(/^\s*>\s?/, ""));
      blocks.push(
        <blockquote key={blocks.length}>
          {inline(quote.join(" "), "quote")}
        </blockquote>,
      );
      continue;
    } else {
      paragraph.push(line.trim());
    }
    i++;
  }
  flushParagraph();
  return <div className="ax-markdown">{blocks}</div>;
}
