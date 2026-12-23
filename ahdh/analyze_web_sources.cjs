/* Parse committed JavaScript or TypeScript source without executing it. */
const fs = require("node:fs");
const path = require("node:path");

const ts = require(path.resolve(process.argv[2]));
const documents = JSON.parse(fs.readFileSync(0, "utf8"));

function analyze({ name, source }) {
  const tree = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true);
  if (tree.parseDiagnostics.length) {
    return { name, symbols: [], imports: [], syntaxErrors: tree.parseDiagnostics.length };
  }
  const symbols = new Set();
  const imports = new Set();
  for (const statement of tree.statements) {
    if ((ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement))
        && statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)) {
      imports.add(statement.moduleSpecifier.text);
    }
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) symbols.add(declaration.name.text);
      }
    } else if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)
        || ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)
        || ts.isEnumDeclaration(statement) || ts.isModuleDeclaration(statement)) {
      if (statement.name && ts.isIdentifier(statement.name)) symbols.add(statement.name.text);
    }
  }
  return { name, symbols: [...symbols], imports: [...imports], syntaxErrors: 0 };
}

process.stdout.write(JSON.stringify({ parserVersion: ts.version, files: documents.map(analyze) }));
