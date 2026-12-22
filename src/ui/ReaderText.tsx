import { memo, useMemo } from "react";

// 只按已存在的换行分块。匹配位置变化时重排命中段，跨块选文的字符偏移保持不变。
function blocksOf(body: string) {
  const blocks: { offset: number; text: string }[] = [];
  for (let at = 0; at < body.length;) {
    const newline = body.indexOf("\n", at + 2048);
    const end = newline < 0 ? body.length : newline + 1;
    blocks.push({ offset: at, text: body.slice(at, end) });
    at = end;
  }
  return blocks;
}

type Props = { body: string; match?: number; length: number };

export const ReaderText = memo(function ReaderText({ body, match, length }: Props) {
  const blocks = useMemo(() => blocksOf(body), [body]);
  function contents(text: string, offset: number) {
    if (match === undefined || offset >= match + length || offset + text.length <= match) return text;
    const start = Math.max(0, match - offset);
    const end = Math.min(text.length, match + length - offset);
    return <>{text.slice(0, start)}<mark>{text.slice(start, end)}</mark>{text.slice(end)}</>;
  }
  if (blocks.length <= 1) return contents(body, 0);
  return <>{blocks.map(({ offset, text }) =>
    <span className="paper-block" key={offset}>{contents(text, offset)}</span>)}</>;
});
