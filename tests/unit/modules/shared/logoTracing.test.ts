import { readFileSync } from "fs";
import { join } from "path";

// `public/` no viaja en el bundle serverless; sin este trazado los PDF responden 500.
describe("next.config: logo de los PDF", () => {
  it("incluye public/logo.png en el trazado de las rutas /api/v1", () => {
    const config = readFileSync(join(process.cwd(), "next.config.mjs"), "utf8");

    expect(config).toMatch(/outputFileTracingIncludes/);
    expect(config).toMatch(/"\/api\/v1\/\*\*\/\*":\s*\[\s*"\.\/public\/logo\.png"\s*\]/);
  });
});
