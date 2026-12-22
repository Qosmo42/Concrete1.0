import MarkdownIt from "markdown-it";
import katex from "katex";

const md = new MarkdownIt({ html: false, linkify: false, typographer: false });
const formula = (value: string, displayMode = false) =>
  katex.renderToString(value, {
    displayMode,
    output: "mathml",
    trust: false,
    throwOnError: false,
    strict: "ignore",
  });
md.inline.ruler.before("escape", "math", (state, silent) => {
  const from = state.pos;
  if (state.src[from] !== "$" || state.src[from + 1] === " " || state.src[from + 1] === "$") return false;
  let to = from + 1;
  while ((to = state.src.indexOf("$", to)) >= 0 && state.src[to - 1] === "\\") to++;
  if (
    to <= from + 1 ||
    to >= state.posMax ||
    state.src[to - 1] === " " ||
    /\d/.test(state.src[to + 1] || "")
  )
    return false;
  if (!silent) state.push("math", "math", 0).content = state.src.slice(from + 1, to);
  state.pos = to + 1;
  return true;
});
md.block.ruler.before(
  "paragraph",
  "display",
  (state, start, end, silent) => {
    const from = state.bMarks[start] + state.tShift[start];
    if (!state.src.startsWith("$$", from)) return false;
    const to = state.src.indexOf("$$", from + 2);
    if (to < 0) return false;
    let stop = start;
    while (stop < end && state.eMarks[stop] < to + 2) stop++;
    if (stop >= end || state.src.slice(to + 2, state.eMarks[stop]).trim()) return false;
    if (!silent) {
      const token = state.push("display", "math", 0);
      token.content = state.src.slice(from + 2, to);
      token.map = [start, stop + 1];
    }
    state.line = stop + 1;
    return true;
  },
  { alt: ["paragraph"] },
);
md.renderer.rules.math = (ts, i) => formula(ts[i].content);
md.renderer.rules.display = (ts, i) => '<div class="formula">' + formula(ts[i].content, true) + "</div>";
md.renderer.rules.image = (ts, i) => {
  const src = ts[i].attrGet("src") || "";
  return /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/i.test(src)
    ? '<img alt="" src="' + src + '">'
    : '<span class="imageRef">' + md.utils.escapeHtml(ts[i].content || src) + "</span>";
};
md.renderer.rules.link_open = () => "<span class='link'>";
md.renderer.rules.link_close = () => "</span>";
export function render(source: string) {
  const env = {},
    tokens = md.parse(source, env),
    headings = [];
  for (const [i, token] of tokens.entries())
    if (token.type === "heading_open") {
      const line = token.map![0];
      token.attrSet("id", "section-" + line);
      headings.push({ line, level: Number(token.tag[1]), text: tokens[i + 1].content });
    }
  return { html: md.renderer.render(tokens, md.options, env), headings };
}
export const sample = String.raw`# Sampling a signal

A sensor measures a continuous voltage. A recorder keeps only the values at evenly spaced instants. How much of the original signal survives?

## The sampling interval

For a clock frequency $f_s$, the time between samples is $T_s=1/f_s$. Recording a sinusoid of frequency $f_0$ gives

$$
x[n]=A\cos\left(2\pi\frac{f_0}{f_s}n+\varphi\right).
$$

## Two tones, one reading

At **8 kHz**, two cosine waves at 2 kHz and 6 kHz agree at every sample when their initial phases are zero.

| Clock rate | Input tone | Observed |
|:-----------|-----------:|---------:|
| 8 kHz | 2 kHz | 2 kHz |
| 8 kHz | 6 kHz | 2 kHz |
| 16 kHz | 6 kHz | 6 kHz |

> Doubling the sample rate separates the two tones.

## Filter placement

An analog low-pass filter attenuates frequencies that would fold into the passband before the converter takes a sample.`;
