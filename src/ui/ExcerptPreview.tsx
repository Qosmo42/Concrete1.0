import { attribution, type Excerpt } from "../domain/materials";

export function ExcerptPreview({ quote }: { quote?: Excerpt }) {
  if (!quote) return null;
  return <div className="excerpt-preview" role="region" aria-label="当前选文" tabIndex={0}>
    <small>{attribution(quote)}</small>
    {quote.text.length <= 4096 ? quote.text : quote.text.slice(0, 4096) + "…（仅预览前 4096 个字符）"}
  </div>;
}
