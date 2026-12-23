import { collectSites } from "./behavior.js";
import { terms } from "./task.js";
import type ts from "typescript";
import { compiler } from "./compiler.js";
import fs from "node:fs";
import path from "node:path";
import ignore from "ignore";

export const excluded = [
  ".git",
  ".codex",
  ".codeatlas",
  "node_modules",
  "dist",
  "build",
  "coverage",
  ".next",
  ".cache",
];
export function files(root: string) {
  const result: string[] = [];
  const rules: ((name: string) => boolean | undefined)[] = [];
  function walk(prefix: string) {
    const directory = path.join(root, prefix);
    const file = path.join(directory, ".gitignore");
    const matcher = ignore();
    if (fs.existsSync(file) && fs.lstatSync(file).isFile())
      matcher.add(fs.readFileSync(file, "utf8"));
    rules.push((name) => {
      const match = matcher.test(name.slice(prefix.length));
      return match.ignored ? true : match.unignored ? false : undefined;
    });
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (excluded.includes(entry.name) || entry.isSymbolicLink()) continue;
      const name = prefix + entry.name + (entry.isDirectory() ? "/" : "");
      if (rules.reduce((skip, rule) => rule(name) ?? skip, false)) continue;
      if (entry.isDirectory()) walk(name);
      else if (entry.isFile() && /\.(?:[cm]?[jt]s|[jt]sx)$/i.test(name))
        result.push(name);
    }
    rules.pop();
  }
  walk("");
  return result.sort();
}

export function parse(file: string, source: string) {
  const ts = compiler();
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const symbols: {
    name: string;
    kind: string;
    line: number;
    end: number;
    exported: boolean;
    references: string[];
    keywords: string[];
    counts: number[];
    comments: string[];
  }[] = [];
  const forwards: { name: string; original: string; spec?: string }[] = [];
  function keywords(node: ts.Node) {
    const tf = new Map<string, number>();
    for (const word of terms(node.getText(ast), false))
      tf.set(word, (tf.get(word) ?? 0) + 1);
    return {
      keywords: [...tf.keys()],
      counts: [...tf.values()],
      comments: terms(source.slice(node.getFullStart(), node.getStart(ast))),
    };
  }
  const bindings: { local: string; imported: string; spec: string }[] = [];
  function references(node: ts.Node) {
    const names = new Set<string>();
    function collect(child: ts.Node) {
      if (
        ts.isIdentifier(child) &&
        !(
          ts.isPropertyAccessExpression(child.parent) &&
          child.parent.name === child
        )
      )
        names.add(child.text);
      ts.forEachChild(child, collect);
    }
    collect(node);
    return [...names];
  }
  const imports = new Set<string>();
  let defaultName: string | undefined;
  const exports = new Set<string>();
  const line = (offset: number) =>
    ast.getLineAndCharacterOfPosition(offset).line + 1;
  function visit(n: ts.Node) {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) {
      if (n.moduleSpecifier && ts.isStringLiteralLike(n.moduleSpecifier))
        imports.add(n.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(n) &&
      (n.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(n.expression) && n.expression.text === "require"))
    ) {
      const arg = n.arguments[0];
      if (arg && ts.isStringLiteralLike(arg)) imports.add(arg.text);
    }
    if (ts.isVariableStatement(n) && ts.isBlock(n.parent)) {
      for (const decl of n.declarationList.declarations) {
        const init = decl.initializer;
        if (!ts.isIdentifier(decl.name) || !init) continue;
        if (
          ts.isArrowFunction(init) ||
          ts.isFunctionExpression(init) ||
          (ts.isCallExpression(init) && init.arguments.some(ts.isArrowFunction))
        ) {
          symbols.push({
            name: decl.name.text,
            kind: "nested",
            line: line(n.getStart(ast)),
            end: line(n.end),
            exported: false,
            references: references(n),
            ...keywords(n),
          });
        }
      }
    }
    ts.forEachChild(n, visit);
  }
  visit(ast);
  for (const node of ast.statements) {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteralLike(node.moduleSpecifier)
    ) {
      const spec = node.moduleSpecifier.text;
      const clause = node.importClause;
      if (clause?.name)
        bindings.push({ local: clause.name.text, imported: "default", spec });
      const named = clause?.namedBindings;
      if (named && ts.isNamedImports(named))
        for (const item of named.elements)
          bindings.push({
            local: item.name.text,
            imported: (item.propertyName ?? item.name).text,
            spec,
          });
    }
    const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
    const exported = !!mods?.some(
      (m) => m.kind === ts.SyntaxKind.ExportKeyword,
    );
    const defaultExport = mods?.some(
      (m) => m.kind === ts.SyntaxKind.DefaultKeyword,
    );
    function add(name: string, kind: string) {
      symbols.push({
        name,
        kind,
        line: line(node.getStart(ast)),
        end: line(node.end),
        exported,
        references: references(node),
        ...keywords(node),
      });
      if (exported) exports.add(defaultExport ? "default" : name);
      if (defaultExport) defaultName = name;
    }
    if (ts.isVariableStatement(node)) {
      for (const d of node.declarationList.declarations)
        if (ts.isIdentifier(d.name))
          add(
            d.name.text,
            d.initializer &&
              (ts.isArrowFunction(d.initializer) ||
                ts.isFunctionExpression(d.initializer))
              ? "function"
              : "variable",
          );
    } else if (
      ts.isClassDeclaration(node) ||
      ts.isFunctionDeclaration(node) ||
      ts.isInterfaceDeclaration(node) ||
      ts.isTypeAliasDeclaration(node) ||
      ts.isEnumDeclaration(node)
    ) {
      add(
        node.name?.text ?? "default",
        ts.SyntaxKind[node.kind].replace("Declaration", "").toLowerCase(),
      );
      if (ts.isClassDeclaration(node))
        for (const member of node.members) {
          if (ts.isMethodDeclaration(member))
            symbols.push({
              name: member.name.getText(ast),
              kind: "method",
              line: line(member.getStart(ast)),
              end: line(member.end),
              exported: false,
              references: references(member),
              ...keywords(member),
            });
        }
    } else if (ts.isExportAssignment(node)) {
      exports.add("default");
      if (ts.isIdentifier(node.expression)) defaultName = node.expression.text;
    } else if (ts.isExportDeclaration(node)) {
      const spec =
        node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)
          ? node.moduleSpecifier.text
          : undefined;
      if (!node.exportClause) {
        exports.add("*");
        forwards.push({ name: "*", original: "*", spec });
      } else if (ts.isNamedExports(node.exportClause))
        for (const item of node.exportClause.elements) {
          exports.add(item.name.text);
          forwards.push({
            name: item.name.text,
            original: (item.propertyName ?? item.name).text,
            spec,
          });
        }
      else exports.add(node.exportClause.name.text);
    }
  }
  return {
    symbols,
    sites: collectSites(ts, ast),
    bindings,
    forwards,
    defaultName,
    imports: [...imports],
    exports: [...exports],
  };
}

export function resolver(root: string, names: string[], probes: Set<string>) {
  const ts = compiler();
  // Track successful and failed resolution probes, including inherited configs.
  const track = (name: string) => {
    probes.add(name);
    return name;
  };
  const sys = {
    ...ts.sys,
    readFile: (f: string) => ts.sys.readFile(track(f)),
    fileExists: (f: string) => ts.sys.fileExists(track(f)),
    directoryExists: (f: string) => ts.sys.directoryExists(track(f)),
    realpath: (f: string) => ts.sys.realpath!(track(f)),
  };
  const config = ["tsconfig.json", "jsconfig.json"]
    .map((f) => path.join(root, f))
    .find((f) => sys.fileExists(f));
  const defaults: ts.CompilerOptions = {
    allowJs: true,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
  };
  const known = new Set(names);
  const projects = new Map<string, ReturnType<typeof project>>();
  function project(options: ts.CompilerOptions) {
    return {
      options,
      cache: ts.createModuleResolutionCache(root, (s) => s, options),
    };
  }
  let fallback = project(defaults);
  if (config) {
    const readConfig = (filename: string, includeFiles = false) => {
      const read = ts.readConfigFile(filename, sys.readFile);
      if (read.error)
        throw Error(
          ts.flattenDiagnosticMessageText(read.error.messageText, " "),
        );
      return ts.parseJsonConfigFileContent(
        read.config,
        {
          ...sys,
          readDirectory: includeFiles ? ts.sys.readDirectory : () => [],
        },
        path.dirname(filename),
        {},
        filename,
      );
    };
    const base = readConfig(config);
    fallback = project({ ...defaults, ...base.options });
    for (const ref of base.projectReferences ?? []) {
      const filename = ts.resolveProjectReferencePath(ref);
      if (
        path.relative(root, filename).startsWith("..") ||
        !sys.fileExists(filename)
      )
        continue;
      const child = readConfig(filename, true);
      const scoped = project({ ...defaults, ...child.options });
      for (const file of child.fileNames)
        projects.set(path.resolve(file), scoped);
    }
  }
  return (file: string, imports: string[]) => {
    const { options, cache } = projects.get(path.join(root, file)) ?? fallback;
    const deps = new Map<string, string>();
    for (const spec of imports) {
      const resolved = ts.resolveModuleName(
        spec,
        path.join(root, file),
        options,
        sys,
        cache,
      ).resolvedModule;
      if (!resolved) continue;
      const name = path
        .relative(root, resolved.resolvedFileName)
        .split(path.sep)
        .join("/");
      if (known.has(name)) deps.set(spec, name);
    }
    return Object.fromEntries(deps);
  };
}
