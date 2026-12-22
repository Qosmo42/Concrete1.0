// 词条按语义槽生成。只有显式列出的组合可用于封闭选项，不能拿这套规则猜作者手写的字串。
export type TermPart = { role: string; value: string };
export type WordForm = { name: string; parts: TermPart[]; glue: readonly string[]; short?: string };

export function spell(form: WordForm): string {
  return form.short ?? (form.glue[0] ?? "") + form.parts.map((p, i) => p.value + (form.glue[i + 1] ?? "")).join("");
}

// 有约定简称的形式保存判定参数。例：翻倍和减半的区别是倍率。
export function shorthand(name: string, roles: string[], rows: [string, ...string[]][]): WordForm[] {
  const items = forms(name, roles, rows.map(([, ...values]) => values));
  return items.map((item, i) => ({ ...item, short: rows[i][0] }));
}

export function forms(name: string, roles: string[], rows: string[][], glue: string[] = []): WordForm[] {
  return rows.map(values => {
    if (!values.length || values.length !== roles.length || values.some(v => !v) || glue.length > values.length + 1) {
      throw Error("词条槽位与取值不一致 " + name + " " + values.join("/"));
    }
    return { name, parts: roles.map((role, i) => ({ role, value: values[i] })), glue };
  });
}

export function pairs(name: string, first: string, second: string, rows: [string, string][], join = "") {
  return forms(name, [first, second], rows, ["", join]);
}

export function before(name: string, first: string, value: string, second: string, ends: string[]) {
  return forms(name, [first, second], ends.map(v => [value, v]));
}

export function after(name: string, first: string, starts: string[], second: string, value: string) {
  return forms(name, [first, second], starts.map(v => [v, value]));
}
