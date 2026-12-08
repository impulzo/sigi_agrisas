import fs from "fs";
import os from "os";
import path from "path";
import ts from "typescript";

const ROOT = path.resolve(__dirname, "../../../../../..");

// Next.js 14 exige que `maxDuration` sea un literal estáticamente analizable (no se admite
// una constante importada), por eso el valor se repite en cada route.ts y se valida aquí.
const EXPORT_MAX_DURATION_SECONDS = 60;
const MIN_EXPORT_ROUTES = 17;
const BY_DEPARTMENT_ROUTE = "app/api/v1/admin/reports/inventory/by-department/route.ts";

// Rutas de export exentas del guard. Cada entrada exige un motivo no vacío.
const EXEMPT: ReadonlyArray<{ route: string; reason: string }> = [
  { route: BY_DEPARTMENT_ROUTE, reason: "su PDF no termina en 60 s; declara 300" },
];

const EXPORT_MARKERS = /renderToBuffer|Workbook/;

type ExportRoute = { route: string; method: string };

function walk(dir: string, match: (file: string) => boolean, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, match, acc);
    else if (match(full)) acc.push(full);
  }
  return acc;
}

function parse(file: string): ts.SourceFile {
  return ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

function lowerCamel(name: string): string {
  return name.charAt(0).toLowerCase() + name.slice(1);
}

// `<instanciaLowerCamel>.<método>` de cada método de controller que renderiza PDF/XLSX.
function discoverExportMethods(): Set<string> {
  const controllersDir = path.join(ROOT, "src/modules");
  const files = walk(controllersDir, (f) => /infrastructure[\\/]http[\\/][^\\/]*Controller\.ts$/.test(f));
  const found = new Set<string>();
  for (const file of files) {
    const source = parse(file);
    source.forEachChild((node) => {
      if (!ts.isClassDeclaration(node) || !node.name) return;
      const instance = lowerCamel(node.name.text);
      for (const member of node.members) {
        if (!ts.isMethodDeclaration(member) || !member.body || !ts.isIdentifier(member.name)) continue;
        if (EXPORT_MARKERS.test(member.body.getText(source))) found.add(`${instance}.${member.name.text}`);
      }
    });
  }
  return found;
}

function discoverExportRoutes(): ExportRoute[] {
  const methods = discoverExportMethods();
  const routes = walk(path.join(ROOT, "app/api/v1"), (f) => path.basename(f) === "route.ts");
  const result: ExportRoute[] = [];
  for (const file of routes) {
    const text = fs.readFileSync(file, "utf8");
    for (const m of methods) {
      const [instance, method] = m.split(".");
      if (new RegExp(`\\b${instance}\\.${method}\\b`).test(text)) {
        result.push({ route: path.relative(ROOT, file).split(path.sep).join("/"), method: m });
      }
    }
  }
  return result;
}

// Devuelve el valor literal de `export const maxDuration`, o un motivo si no es un literal numérico.
function readMaxDuration(file: string): { value: number } | { problem: string } {
  const source = parse(file);
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    const exported = statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (!exported) continue;
    for (const decl of statement.declarationList.declarations) {
      if (!ts.isIdentifier(decl.name) || decl.name.text !== "maxDuration") continue;
      if (decl.initializer && ts.isNumericLiteral(decl.initializer)) return { value: Number(decl.initializer.text) };
      return { problem: "maxDuration debe ser un literal numérico (no constante importada ni expresión)" };
    }
  }
  return { problem: "no declara `export const maxDuration`" };
}

function validateMaxDuration(file: string, route: string, method: string): string | null {
  const result = readMaxDuration(file);
  if ("problem" in result) {
    return `${route} (${method}): ${result.problem}; debe ser \`export const maxDuration = ${EXPORT_MAX_DURATION_SECONDS};\``;
  }
  if (result.value !== EXPORT_MAX_DURATION_SECONDS) {
    return `${route} (${method}): maxDuration = ${result.value}; debe ser ${EXPORT_MAX_DURATION_SECONDS}`;
  }
  return null;
}

function partitionRoutes(
  routes: ExportRoute[],
  exempt: ReadonlyArray<{ route: string; reason: string }>,
): { checked: ExportRoute[]; skipped: ExportRoute[] } {
  const exemptRoutes = new Set(exempt.map((e) => e.route));
  const checked: ExportRoute[] = [];
  const skipped: ExportRoute[] = [];
  for (const route of routes) {
    if (exemptRoutes.has(route.route)) skipped.push(route);
    else checked.push(route);
  }
  return { checked, skipped };
}

function exemptionProblems(
  exempt: ReadonlyArray<{ route: string; reason: string }>,
  discovered: ReadonlySet<string>,
): string[] {
  const problems: string[] = [];
  for (const e of exempt) {
    if (e.reason.trim().length === 0) problems.push(`${e.route}: la exención requiere motivo`);
    if (!discovered.has(e.route)) problems.push(`${e.route}: la ruta exenta no existe entre las descubiertas`);
  }
  return problems;
}

describe("rutas de export declaran maxDuration", () => {
  const routes = discoverExportRoutes();

  it("el descubrimiento encuentra al menos las rutas de export conocidas", () => {
    const distinct = new Set(routes.map((r) => r.route));
    expect(distinct.size).toBeGreaterThanOrEqual(MIN_EXPORT_ROUTES);
  });

  it("las exenciones declaradas son válidas", () => {
    expect(exemptionProblems(EXEMPT, new Set(routes.map((r) => r.route)))).toEqual([]);
  });

  const cases = partitionRoutes(routes, EXEMPT).checked.map((r) => [r.route, r.method] as const);

  it.each(cases)("%s (%s) declara maxDuration = 60", (route, method) => {
    const msg = validateMaxDuration(path.join(ROOT, route), route, method);
    if (msg !== null) throw new Error(msg);
  });

  it("inventario por departamento declara maxDuration = 300", () => {
    expect(readMaxDuration(path.join(ROOT, BY_DEPARTMENT_ROUTE))).toEqual({ value: 300 });
  });
});

describe("exenciones explícitas", () => {
  const exemptRoute = "app/api/v1/admin/x/route.ts";
  const otherRoute = "app/api/v1/admin/y/route.ts";

  it("una ruta exenta queda en skipped y no en checked", () => {
    const routes: ExportRoute[] = [
      { route: exemptRoute, method: "controller.export" },
      { route: otherRoute, method: "controller.export" },
    ];
    const { checked, skipped } = partitionRoutes(routes, [{ route: exemptRoute, reason: "motivo" }]);
    expect(skipped.map((r) => r.route)).toContain(exemptRoute);
    expect(checked.map((r) => r.route)).not.toContain(exemptRoute);
    expect(checked.map((r) => r.route)).toContain(otherRoute);
  });

  it("una exención sin motivo produce un problema", () => {
    const problems = exemptionProblems([{ route: exemptRoute, reason: "   " }], new Set([exemptRoute]));
    expect(problems.some((p) => p.includes(exemptRoute) && p.includes("motivo"))).toBe(true);
  });

  it("una exención de una ruta no descubierta produce un problema", () => {
    const problems = exemptionProblems([{ route: exemptRoute, reason: "motivo" }], new Set([otherRoute]));
    expect(problems.some((p) => p.includes("no existe"))).toBe(true);
  });

  it("una exención válida no produce problemas", () => {
    expect(exemptionProblems([{ route: exemptRoute, reason: "motivo" }], new Set([exemptRoute]))).toEqual([]);
  });
});

describe("validateMaxDuration detecta violaciones sintéticas", () => {
  const route = "app/api/v1/synthetic/route.ts";
  const method = "controller.export";
  let dir: string;

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "maxdur-"));
  });

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("sin export const maxDuration reporta que no declara", () => {
    const file = path.join(dir, "route.ts");
    fs.writeFileSync(file, "export async function GET() {}\n");
    expect(validateMaxDuration(file, route, method)).toContain("no declara");
  });

  it("una constante importada no es literal numérico", () => {
    const file = path.join(dir, "route.ts");
    fs.writeFileSync(file, 'import { X } from "./x"; export const maxDuration = X;\n');
    expect(validateMaxDuration(file, route, method)).toContain("literal numérico");
  });

  it("una expresión no es literal numérico", () => {
    const file = path.join(dir, "route.ts");
    fs.writeFileSync(file, "export const maxDuration = 30 * 2;\n");
    expect(validateMaxDuration(file, route, method)).toContain("literal numérico");
  });

  it("un literal distinto de 60 reporta el valor y el esperado", () => {
    const file = path.join(dir, "route.ts");
    fs.writeFileSync(file, "export const maxDuration = 300;\n");
    const msg = validateMaxDuration(file, route, method);
    expect(msg).toContain("maxDuration = 300");
    expect(msg).toContain("debe ser 60");
  });

  it("un literal 60 es válido", () => {
    const file = path.join(dir, "route.ts");
    fs.writeFileSync(file, "export const maxDuration = 60;\n");
    expect(validateMaxDuration(file, route, method)).toBeNull();
  });
});
