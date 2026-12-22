import type { SqlExecutor } from './sqlClient';

type Row = Record<string, unknown>;

interface TableSchema {
  name: string;
  columns: string[];
  primaryKey: string | null;
  defaults: Record<string, unknown>;
  rows: Row[];
}

export interface MemorySqlExecutor extends SqlExecutor {
  getTable(name: string): Row[];
  reset(): void;
}

/**
 * Splits a SQL clause by top-level commas (ignoring commas inside parentheses or single-quoted strings).
 */
function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let inQuote = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === "'" && input[i - 1] !== '\\') {
      if (inQuote && input[i + 1] === "'") {
        current += "''";
        i++;
        continue;
      }
      inQuote = !inQuote;
      current += ch;
    } else if (!inQuote && ch === '(') {
      depth++;
      current += ch;
    } else if (!inQuote && ch === ')') {
      depth--;
      current += ch;
    } else if (!inQuote && depth === 0 && ch === ',') {
      parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0) {
    parts.push(current.trim());
  }
  return parts;
}

function unquote(value: string): string {
  if (value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'").replace(/\\'/g, "'");
  }
  return value;
}

interface ParamCursor {
  params: unknown[];
  index: number;
}

function parseLiteralOrParam(token: string, cursor: ParamCursor): unknown {
  const trimmed = token.trim();
  if (trimmed === '?') {
    if (cursor.index >= cursor.params.length) {
      throw new Error(`MemorySql: missing bound parameter at index ${cursor.index}`);
    }
    return cursor.params[cursor.index++];
  }
  if (/^NULL$/i.test(trimmed)) return null;
  if (/^TRUE$/i.test(trimmed)) return true;
  if (/^FALSE$/i.test(trimmed)) return false;
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return unquote(trimmed);
  }
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }
  return trimmed;
}

/**
 * Tokenizer for WHERE boolean expressions.
 */
interface Token {
  type: 'IDENT' | 'PARAM' | 'STRING' | 'NUMBER' | 'OP' | 'LPAREN' | 'RPAREN' | 'COMMA' | 'KEYWORD';
  value: string;
}

const KEYWORDS = new Set(['AND', 'OR', 'NOT', 'IS', 'NULL', 'IN', 'LIKE', 'TRUE', 'FALSE']);

function tokenizeWhere(clause: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < clause.length) {
    const ch = clause[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '?') {
      tokens.push({ type: 'PARAM', value: '?' });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'LPAREN', value: '(' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'RPAREN', value: ')' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'COMMA', value: ',' });
      i++;
      continue;
    }
    if (ch === "'") {
      let str = '';
      i++;
      while (i < clause.length) {
        if (clause[i] === "'" && clause[i + 1] === "'") {
          str += "'";
          i += 2;
        } else if (clause[i] === '\\' && clause[i + 1] === "'") {
          str += "'";
          i += 2;
        } else if (clause[i] === "'") {
          i++;
          break;
        } else {
          str += clause[i++];
        }
      }
      tokens.push({ type: 'STRING', value: str });
      continue;
    }
    const twoChar = clause.slice(i, i + 2);
    if (twoChar === '!=' || twoChar === '<>' || twoChar === '<=' || twoChar === '>=') {
      tokens.push({ type: 'OP', value: twoChar });
      i += 2;
      continue;
    }
    if (ch === '=' || ch === '<' || ch === '>') {
      tokens.push({ type: 'OP', value: ch });
      i++;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '-' && /[0-9]/.test(clause[i + 1] ?? ''))) {
      let num = ch;
      i++;
      while (i < clause.length && /[0-9.]/.test(clause[i])) {
        num += clause[i++];
      }
      tokens.push({ type: 'NUMBER', value: num });
      continue;
    }
    if (/[a-zA-Z_`]/.test(ch)) {
      let ident = '';
      while (i < clause.length && /[a-zA-Z0-9_.`]/.test(clause[i])) {
        ident += clause[i++];
      }
      const clean = ident.replace(/`/g, '');
      const upper = clean.toUpperCase();
      if (KEYWORDS.has(upper)) {
        tokens.push({ type: 'KEYWORD', value: upper });
      } else {
        tokens.push({ type: 'IDENT', value: clean });
      }
      continue;
    }
    throw new Error(`MemorySql: unexpected character '${ch}' in WHERE clause: ${clause}`);
  }
  return tokens;
}

type Predicate = (row: Row) => boolean;

function compareValues(left: unknown, op: string, right: unknown): boolean {
  if (left === null || left === undefined || right === null || right === undefined) {
    return false;
  }
  if (op === '=') {
    return String(left) === String(right) || left === right;
  }
  if (op === '!=' || op === '<>') {
    return String(left) !== String(right) && left !== right;
  }
  const lNum = typeof left === 'number' ? left : Number(left);
  const rNum = typeof right === 'number' ? right : Number(right);
  const bothNumbers =
    !Number.isNaN(lNum) && !Number.isNaN(rNum) && typeof left === 'number' && typeof right === 'number';
  const l = bothNumbers ? lNum : String(left);
  const r = bothNumbers ? rNum : String(right);
  switch (op) {
    case '<':
      return l < r;
    case '<=':
      return l <= r;
    case '>':
      return l > r;
    case '>=':
      return l >= r;
    default:
      throw new Error(`MemorySql: unsupported operator '${op}'`);
  }
}

function matchLike(value: unknown, pattern: string): boolean {
  if (value === null || value === undefined) return false;
  const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regexStr = '^' + escaped.replace(/%/g, '.*').replace(/_/g, '.') + '$';
  return new RegExp(regexStr, 'i').test(String(value));
}

function compileWhere(clause: string | null, cursor: ParamCursor): Predicate {
  if (!clause || clause.trim().length === 0) {
    return () => true;
  }
  const tokens = tokenizeWhere(clause);
  let pos = 0;

  function peek(): Token | undefined {
    return tokens[pos];
  }
  function consume(): Token {
    const tok = tokens[pos++];
    if (!tok) throw new Error('MemorySql: unexpected end of WHERE clause');
    return tok;
  }

  function readValue(): unknown {
    const tok = consume();
    if (tok.type === 'PARAM') {
      if (cursor.index >= cursor.params.length) {
        throw new Error(`MemorySql: missing bound parameter at index ${cursor.index}`);
      }
      return cursor.params[cursor.index++];
    }
    if (tok.type === 'STRING') return tok.value;
    if (tok.type === 'NUMBER') return Number(tok.value);
    if (tok.type === 'KEYWORD' && tok.value === 'NULL') return null;
    if (tok.type === 'KEYWORD' && tok.value === 'TRUE') return 1;
    if (tok.type === 'KEYWORD' && tok.value === 'FALSE') return 0;
    return tok.value;
  }

  function parseOr(): Predicate {
    let left = parseAnd();
    while (peek()?.type === 'KEYWORD' && peek()?.value === 'OR') {
      consume();
      const right = parseAnd();
      const prev = left;
      left = (row) => prev(row) || right(row);
    }
    return left;
  }

  function parseAnd(): Predicate {
    let left = parsePrimary();
    while (peek()?.type === 'KEYWORD' && peek()?.value === 'AND') {
      consume();
      const right = parsePrimary();
      const prev = left;
      left = (row) => prev(row) && right(row);
    }
    return left;
  }

  function parsePrimary(): Predicate {
    const tok = peek();
    if (!tok) throw new Error('MemorySql: expected expression in WHERE clause');
    if (tok.type === 'LPAREN') {
      consume();
      const expr = parseOr();
      if (peek()?.type !== 'RPAREN') {
        throw new Error('MemorySql: missing closing parenthesis in WHERE clause');
      }
      consume();
      return expr;
    }
    if (tok.type === 'KEYWORD' && tok.value === 'NOT') {
      consume();
      const expr = parsePrimary();
      return (row) => !expr(row);
    }

    const colTok = consume();
    const colName = colTok.value.includes('.') ? colTok.value.split('.').pop()! : colTok.value;
    const opTok = consume();

    if (opTok.type === 'KEYWORD' && opTok.value === 'IS') {
      let negated = false;
      if (peek()?.type === 'KEYWORD' && peek()?.value === 'NOT') {
        consume();
        negated = true;
      }
      const nullTok = consume();
      if (nullTok.type !== 'KEYWORD' || nullTok.value !== 'NULL') {
        throw new Error('MemorySql: expected NULL after IS [NOT]');
      }
      return (row) => {
        const isNull = row[colName] === null || row[colName] === undefined;
        return negated ? !isNull : isNull;
      };
    }

    if (opTok.type === 'KEYWORD' && (opTok.value === 'IN' || opTok.value === 'NOT')) {
      let negated = false;
      if (opTok.value === 'NOT') {
        negated = true;
        const inTok = consume();
        if (inTok.type !== 'KEYWORD' || inTok.value !== 'IN') {
          throw new Error(`MemorySql: expected IN after NOT, got ${inTok.value}`);
        }
      }
      if (consume().type !== 'LPAREN') {
        throw new Error('MemorySql: expected ( after IN');
      }
      const list: unknown[] = [];
      while (peek() && peek()!.type !== 'RPAREN') {
        list.push(readValue());
        if (peek()?.type === 'COMMA') consume();
      }
      consume();
      return (row) => {
        const val = row[colName];
        const found = list.some((item) => String(item) === String(val) || item === val);
        return negated ? !found : found;
      };
    }

    if (opTok.type === 'KEYWORD' && opTok.value === 'LIKE') {
      const pattern = String(readValue());
      return (row) => matchLike(row[colName], pattern);
    }

    if (opTok.type === 'OP') {
      const rhs = readValue();
      return (row) => compareValues(row[colName], opTok.value, rhs);
    }

    throw new Error(`MemorySql: unsupported token '${opTok.value}' in WHERE clause`);
  }

  return parseOr();
}

function assertSingleStatement(query: string): void {
  const trimmed = query.trim().replace(/;+\s*$/, '');
  let inQuote = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === "'" && trimmed[i - 1] !== '\\') {
      inQuote = !inQuote;
    } else if (!inQuote && ch === ';') {
      throw new Error('MemorySql: multi-statement SQL batches are not supported (ADR-0001)');
    }
  }
}

function evaluateSelectExpr(expr: string, rows: Row[], sampleRow: Row | null): { name: string; value: unknown } {
  const aliasMatch = expr.match(/^(.+?)\s+AS\s+`?([a-zA-Z_][a-zA-Z0-9_]*)`?$/i);
  const rawExpr = aliasMatch ? aliasMatch[1].trim() : expr.trim();
  const alias = aliasMatch ? aliasMatch[2] : rawExpr.replace(/`/g, '');

  const coalesceMatch = rawExpr.match(/^COALESCE\((.+),\s*(.+)\)$/i);
  if (coalesceMatch) {
    const inner = evaluateSelectExpr(coalesceMatch[1].trim(), rows, sampleRow);
    const fallback = coalesceMatch[2].trim();
    const fallbackVal = /^NULL$/i.test(fallback)
      ? null
      : /^-?\d+(\.\d+)?$/.test(fallback)
        ? Number(fallback)
        : unquote(fallback);
    return { name: alias, value: inner.value ?? fallbackVal };
  }

  const countDistinctMatch = rawExpr.match(/^COUNT\(\s*DISTINCT\s+`?([a-zA-Z_][a-zA-Z0-9_]*)`?\s*\)$/i);
  if (countDistinctMatch) {
    const col = countDistinctMatch[1];
    const unique = new Set(rows.map((r) => r[col]).filter((v) => v !== null && v !== undefined));
    return { name: alias, value: unique.size };
  }

  const countMatch = rawExpr.match(/^COUNT\(\s*(\*|`?[a-zA-Z_][a-zA-Z0-9_]*`?)\s*\)$/i);
  if (countMatch) {
    const target = countMatch[1].replace(/`/g, '');
    if (target === '*') return { name: alias, value: rows.length };
    return { name: alias, value: rows.filter((r) => r[target] !== null && r[target] !== undefined).length };
  }

  const sumMatch = rawExpr.match(/^SUM\(\s*`?([a-zA-Z_][a-zA-Z0-9_]*)`?\s*\)$/i);
  if (sumMatch) {
    const col = sumMatch[1];
    if (rows.length === 0) return { name: alias, value: 0 };
    const total = rows.reduce((acc, r) => acc + (Number(r[col]) || 0), 0);
    return { name: alias, value: total };
  }

  const cleanCol = rawExpr.replace(/`/g, '');
  const colKey = cleanCol.includes('.') ? cleanCol.split('.').pop()! : cleanCol;
  return { name: aliasMatch ? alias : colKey, value: sampleRow ? (sampleRow[colKey] ?? null) : null };
}

function isAggregateExpr(expr: string): boolean {
  return /\b(COUNT|SUM)\s*\(/i.test(expr);
}

/**
 * Deterministic in-memory SqlExecutor test double supporting the single-statement
 * SQL subset used by SlopWatcher (ADR-0001).
 */
export function createMemorySql(): MemorySqlExecutor {
  const tables = new Map<string, TableSchema>();

  function getSchema(name: string): TableSchema {
    const key = name.replace(/`/g, '').toLowerCase();
    const schema = tables.get(key);
    if (!schema) {
      throw new Error(`MemorySql: table '${name}' does not exist`);
    }
    return schema;
  }

  function handleCreateTable(sql: string): void {
    const match = sql.match(/^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?([a-zA-Z_][a-zA-Z0-9_]*)`?\s*\(([\s\S]+)\)$/i);
    if (!match) {
      throw new Error(`MemorySql: unsupported CREATE TABLE statement: ${sql}`);
    }
    const tableName = match[1].toLowerCase();
    if (tables.has(tableName)) return;

    const defs = splitTopLevelCommas(match[2]);
    const columns: string[] = [];
    const defaults: Record<string, unknown> = {};
    let primaryKey: string | null = null;

    for (const def of defs) {
      const pkConstraint = def.match(/^PRIMARY\s+KEY\s*\(\s*`?([a-zA-Z_][a-zA-Z0-9_]*)`?\s*\)/i);
      if (pkConstraint) {
        primaryKey = pkConstraint[1];
        continue;
      }
      if (/^(UNIQUE|INDEX|KEY|CONSTRAINT|FOREIGN)\b/i.test(def)) {
        continue;
      }
      const colMatch = def.match(/^`?([a-zA-Z_][a-zA-Z0-9_]*)`?\s+/);
      if (!colMatch) continue;
      const colName = colMatch[1];
      columns.push(colName);
      if (/\bPRIMARY\s+KEY\b/i.test(def)) {
        primaryKey = colName;
      }
      const defaultMatch = def.match(/\bDEFAULT\s+('(?:''|[^'])*'|-?\d+(?:\.\d+)?|NULL|TRUE|FALSE)/i);
      if (defaultMatch) {
        const raw = defaultMatch[1];
        if (/^NULL$/i.test(raw)) defaults[colName] = null;
        else if (/^TRUE$/i.test(raw)) defaults[colName] = 1;
        else if (/^FALSE$/i.test(raw)) defaults[colName] = 0;
        else if (raw.startsWith("'")) defaults[colName] = unquote(raw);
        else defaults[colName] = Number(raw);
      }
    }

    tables.set(tableName, { name: tableName, columns, primaryKey, defaults, rows: [] });
  }

  function handleInsert(sql: string, params: unknown[]): void {
    const match = sql.match(
      /^INSERT\s+(IGNORE\s+)?INTO\s+`?([a-zA-Z_][a-zA-Z0-9_]*)`?\s*\(([^)]+)\)\s*VALUES\s*\(([\s\S]+)\)$/i
    );
    if (!match) {
      throw new Error(`MemorySql: unsupported INSERT statement: ${sql}`);
    }
    const ignoreDup = Boolean(match[1]);
    const schema = getSchema(match[2]);
    const colNames = splitTopLevelCommas(match[3]).map((c) => c.replace(/`/g, ''));
    const rawValues = splitTopLevelCommas(match[4]);
    if (colNames.length !== rawValues.length) {
      throw new Error(`MemorySql: column count (${colNames.length}) != value count (${rawValues.length})`);
    }

    const cursor: ParamCursor = { params, index: 0 };
    const row: Row = {};
    for (const col of schema.columns) {
      row[col] = col in schema.defaults ? schema.defaults[col] : null;
    }
    for (let i = 0; i < colNames.length; i++) {
      const val = parseLiteralOrParam(rawValues[i], cursor);
      row[colNames[i]] = val === undefined ? null : val;
    }

    if (schema.primaryKey) {
      const pk = schema.primaryKey;
      const pkVal = row[pk];
      const dup = schema.rows.some((r) => String(r[pk]) === String(pkVal));
      if (dup) {
        if (ignoreDup) return;
        throw new Error(`MemorySql: duplicate primary key '${String(pkVal)}' on table '${schema.name}'`);
      }
    }

    schema.rows.push(row);
  }

  function handleSelect(sql: string, params: unknown[]): Row[] {
    const match = sql.match(/^SELECT\s+([\s\S]+?)\s+FROM\s+`?([a-zA-Z_][a-zA-Z0-9_]*)`?(?:\s+([\s\S]*))?$/i);
    if (!match) {
      throw new Error(`MemorySql: unsupported SELECT statement: ${sql}`);
    }
    const selectClause = match[1].trim();
    const schema = getSchema(match[2]);
    let rest = (match[3] ?? '').trim();

    let limitClause: string | null = null;
    const limitMatch = rest.match(/\bLIMIT\s+(\d+(?:\s*,\s*\d+)?)\s*$/i);
    if (limitMatch) {
      limitClause = limitMatch[1];
      rest = rest.slice(0, limitMatch.index).trim();
    }

    let orderByClause: string | null = null;
    const orderMatch = rest.match(/\bORDER\s+BY\s+([\s\S]+)$/i);
    if (orderMatch) {
      orderByClause = orderMatch[1].trim();
      rest = rest.slice(0, orderMatch.index).trim();
    }

    let groupByClause: string | null = null;
    const groupMatch = rest.match(/\bGROUP\s+BY\s+([\s\S]+)$/i);
    if (groupMatch) {
      groupByClause = groupMatch[1].trim();
      rest = rest.slice(0, groupMatch.index).trim();
    }

    let whereClause: string | null = null;
    const whereMatch = rest.match(/^WHERE\s+([\s\S]+)$/i);
    if (whereMatch) {
      whereClause = whereMatch[1].trim();
    } else if (rest.length > 0) {
      throw new Error(`MemorySql: unsupported trailing SELECT clause: ${rest}`);
    }

    const cursor: ParamCursor = { params, index: 0 };
    const predicate = compileWhere(whereClause, cursor);
    const filtered = schema.rows.filter(predicate);

    const selectExprs = splitTopLevelCommas(selectClause);
    const hasAgg = selectExprs.some((e) => isAggregateExpr(e));

    let resultRows: Row[];
    if (groupByClause) {
      const groupCols = splitTopLevelCommas(groupByClause).map((c) => c.replace(/`/g, ''));
      const groups = new Map<string, Row[]>();
      for (const r of filtered) {
        const key = JSON.stringify(groupCols.map((c) => r[c] ?? null));
        let bucket = groups.get(key);
        if (!bucket) {
          bucket = [];
          groups.set(key, bucket);
        }
        bucket.push(r);
      }
      resultRows = [];
      for (const bucket of groups.values()) {
        const out: Row = {};
        for (const expr of selectExprs) {
          if (expr === '*') {
            Object.assign(out, bucket[0]);
          } else {
            const evaluated = evaluateSelectExpr(expr, bucket, bucket[0]);
            out[evaluated.name] = evaluated.value;
          }
        }
        resultRows.push(out);
      }
    } else if (hasAgg) {
      const out: Row = {};
      for (const expr of selectExprs) {
        const evaluated = evaluateSelectExpr(expr, filtered, filtered[0] ?? null);
        out[evaluated.name] = evaluated.value;
      }
      resultRows = [out];
    } else {
      resultRows = filtered.map((r) => {
        const out: Row = {};
        for (const expr of selectExprs) {
          if (expr === '*') {
            Object.assign(out, r);
          } else {
            const evaluated = evaluateSelectExpr(expr, [r], r);
            out[evaluated.name] = evaluated.value;
          }
        }
        return out;
      });
    }

    if (orderByClause) {
      const orderTerms = splitTopLevelCommas(orderByClause).map((term) => {
        const parts = term.trim().split(/\s+/);
        const col = parts[0].replace(/`/g, '');
        const dir = (parts[1] ?? 'ASC').toUpperCase() === 'DESC' ? -1 : 1;
        return { col, dir };
      });
      resultRows.sort((a, b) => {
        for (const { col, dir } of orderTerms) {
          const av = a[col];
          const bv = b[col];
          if (av === bv) continue;
          if (av === null || av === undefined) return 1 * dir;
          if (bv === null || bv === undefined) return -1 * dir;
          if (typeof av === 'number' && typeof bv === 'number') {
            return (av - bv) * dir;
          }
          return String(av).localeCompare(String(bv)) * dir;
        }
        return 0;
      });
    }

    if (limitClause) {
      const parts = limitClause.split(',').map((n) => Number(n.trim()));
      if (parts.length === 2) {
        resultRows = resultRows.slice(parts[0], parts[0] + parts[1]);
      } else {
        resultRows = resultRows.slice(0, parts[0]);
      }
    }

    return resultRows.map((r) => ({ ...r }));
  }

  function handleUpdate(sql: string, params: unknown[]): void {
    const match = sql.match(
      /^UPDATE\s+`?([a-zA-Z_][a-zA-Z0-9_]*)`?\s+SET\s+([\s\S]+?)(?:\s+WHERE\s+([\s\S]+))?$/i
    );
    if (!match) {
      throw new Error(`MemorySql: unsupported UPDATE statement: ${sql}`);
    }
    const schema = getSchema(match[1]);
    const assignments = splitTopLevelCommas(match[2]);
    const whereClause = match[3] ?? null;

    const cursor: ParamCursor = { params, index: 0 };
    const updates: Array<{ col: string; value: unknown }> = [];
    for (const assignment of assignments) {
      const eqIdx = assignment.indexOf('=');
      if (eqIdx === -1) throw new Error(`MemorySql: invalid SET assignment: ${assignment}`);
      const col = assignment.slice(0, eqIdx).trim().replace(/`/g, '');
      const rawVal = assignment.slice(eqIdx + 1).trim();
      updates.push({ col, value: parseLiteralOrParam(rawVal, cursor) });
    }

    const predicate = compileWhere(whereClause, cursor);
    for (const row of schema.rows) {
      if (predicate(row)) {
        for (const { col, value } of updates) {
          row[col] = value === undefined ? null : value;
        }
      }
    }
  }

  function handleDelete(sql: string, params: unknown[]): void {
    const match = sql.match(/^DELETE\s+FROM\s+`?([a-zA-Z_][a-zA-Z0-9_]*)`?(?:\s+WHERE\s+([\s\S]+))?$/i);
    if (!match) {
      throw new Error(`MemorySql: unsupported DELETE statement: ${sql}`);
    }
    const schema = getSchema(match[1]);
    const cursor: ParamCursor = { params, index: 0 };
    const predicate = compileWhere(match[2] ?? null, cursor);
    schema.rows = schema.rows.filter((r) => !predicate(r));
  }

  return {
    async execute<T = Row>(query: string, params: unknown[] = []): Promise<T[]> {
      assertSingleStatement(query);
      const normalized = query.trim().replace(/;+\s*$/, '').replace(/\s+/g, ' ');
      if (/^CREATE\s+TABLE\b/i.test(normalized)) {
        handleCreateTable(normalized);
        return [];
      }
      if (/^INSERT\b/i.test(normalized)) {
        handleInsert(normalized, params);
        return [];
      }
      if (/^SELECT\b/i.test(normalized)) {
        return handleSelect(normalized, params) as T[];
      }
      if (/^UPDATE\b/i.test(normalized)) {
        handleUpdate(normalized, params);
        return [];
      }
      if (/^DELETE\b/i.test(normalized)) {
        handleDelete(normalized, params);
        return [];
      }
      throw new Error(`MemorySql: unsupported SQL statement: ${normalized}`);
    },
    getTable(name: string): Row[] {
      const schema = tables.get(name.toLowerCase());
      return schema ? schema.rows.map((r) => ({ ...r })) : [];
    },
    reset(): void {
      tables.clear();
    },
  };
}
