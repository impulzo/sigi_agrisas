import fs from "fs";
import os from "os";
import path from "path";
import ts from "typescript";

const ROOT = path.resolve(__dirname, "../../../../../..");
const FORBIDDEN_PACKAGES = ["@react-pdf/renderer", "xlsx"] as const;

const ENTRY_POINTS = [
  "src/modules/payments/infrastructure/http/PaymentsController.ts",
  "src/modules/expenses/infrastructure/http/ExpensesController.ts",
  "src/modules/inventory/infrastructure/http/InventoryMovementsController.ts",
  "src/modules/quotes/infrastructure/http/QuotesController.ts",
  "src/modules/billing/infrastructure/http/BillingController.ts",
  "src/modules/billing/infrastructure/services/FakeFacturamaGateway.ts",
  "src/modules/reports/infrastructure/http/ReportsController.ts",
  "src/modules/payments/infrastructure/di/container.ts",
  "src/modules/expenses/infrastructure/di/container.ts",
  "src/modules/inventory/infrastructure/di/container.ts",
  "src/modules/quotes/infrastructure/di/container.ts",
  "src/modules/billing/infrastructure/di/container.ts",
  "src/modules/reports/infrastructure/di/container.ts",
];

function loadCompilerOptions(): ts.CompilerOptions {
  const configPath = path.join(ROOT, "tsconfig.json");
  const { config } = ts.readConfigFile(configPath, ts.sys.readFile);
  return ts.parseJsonConfigFileContent(config, ts.sys, ROOT).options;
}

function isTypeOnlyImport(node: ts.ImportDeclaration): boolean {
  const clause = node.importClause;
  if (!clause) return false;
  if (clause.isTypeOnly) return true;
  const bindings = clause.namedBindings;
  return (
    !clause.name &&
    !!bindings &&
    ts.isNamedImports(bindings) &&
    bindings.elements.length > 0 &&
    bindings.elements.every((el) => el.isTypeOnly)
  );
}

// Only top-level runtime imports: `import type` and `import()` are excluded on purpose.
function staticRuntimeSpecifiers(fileName: string): string[] {
  const source = ts.createSourceFile(
    fileName,
    ts.sys.readFile(fileName) ?? "",
    ts.ScriptTarget.Latest,
    false,
    fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
  const specifiers: string[] = [];
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      if (!isTypeOnlyImport(statement)) specifiers.push(statement.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(statement) &&
      !statement.isTypeOnly &&
      statement.moduleSpecifier &&
      ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      specifiers.push(statement.moduleSpecifier.text);
    }
  }
  return specifiers;
}

function findForbiddenChain(
  entry: string,
  options: ts.CompilerOptions,
  forbidden: string
): string[] | null {
  const start = path.isAbsolute(entry) ? entry : path.join(ROOT, entry);
  const parent = new Map<string, string | null>([[start, null]]);
  const queue = [start];

  const chainTo = (file: string) => {
    const chain: string[] = [];
    for (let cur: string | null = file; cur; cur = parent.get(cur) ?? null) {
      chain.unshift(path.relative(ROOT, cur));
    }
    return chain;
  };

  while (queue.length > 0) {
    const file = queue.shift()!;
    for (const spec of staticRuntimeSpecifiers(file)) {
      if (spec === forbidden || spec.startsWith(`${forbidden}/`)) return [...chainTo(file), spec];
      const resolved = ts.resolveModuleName(spec, file, options, ts.sys).resolvedModule;
      if (!resolved || resolved.isExternalLibraryImport) continue;
      const next = resolved.resolvedFileName;
      if (next.endsWith(".d.ts") || parent.has(next)) continue;
      parent.set(next, file);
      queue.push(next);
    }
  }
  return null;
}

describe("librerías de export fuera del grafo de arranque", () => {
  const options = loadCompilerOptions();

  describe.each(FORBIDDEN_PACKAGES)("%s", (forbidden) => {
    it.each(ENTRY_POINTS)(`%s no importa estáticamente ${forbidden}`, (entry) => {
      const chain = findForbiddenChain(entry, options, forbidden);
      expect(chain && chain.join("\n  → ")).toBeNull();
    });
  });
});

describe("guard detecta violaciones sintéticas", () => {
  const options = loadCompilerOptions();
  let dir: string;

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "guard-"));
    fs.writeFileSync(path.join(dir, "dep.ts"), `import * as XLSX from "xlsx"; export const x = XLSX;\n`);
    fs.writeFileSync(path.join(dir, "entry.ts"), `import "./dep";\n`);
    fs.writeFileSync(
      path.join(dir, "entry-type.ts"),
      `import type { WorkBook } from "xlsx"; export type T = WorkBook;\n`
    );
    fs.writeFileSync(
      path.join(dir, "entry-dyn.ts"),
      `export async function f() { return import("xlsx"); }\n`
    );
  });

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("detecta import estático transitivo", () => {
    const chain = findForbiddenChain(path.join(dir, "entry.ts"), options, "xlsx");
    expect(chain).not.toBeNull();
    expect(chain![chain!.length - 1]).toBe("xlsx");
    expect(chain!.some((file) => file.endsWith("entry.ts"))).toBe(true);
    expect(chain!.some((file) => file.endsWith("dep.ts"))).toBe(true);
  });

  it("ignora import type", () => {
    const chain = findForbiddenChain(path.join(dir, "entry-type.ts"), options, "xlsx");
    expect(chain).toBeNull();
  });

  it("ignora import dinámico", () => {
    const chain = findForbiddenChain(path.join(dir, "entry-dyn.ts"), options, "xlsx");
    expect(chain).toBeNull();
  });
});
