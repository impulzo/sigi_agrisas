import { readFileSync } from "fs";
import { join } from "path";
import { resolvePdfLogoSource } from "@/shared/infrastructure/pdf/resolvePdfLogoSource";

const PDF_LOGO = join(process.cwd(), "public", "logo-pdf.png");

describe("logo de los PDF", () => {
  // `public/` no viaja en el bundle serverless; sin este trazado los PDF responden 500.
  it("next.config incluye public/logo-pdf.png en el trazado de las rutas /api/v1", () => {
    const config = readFileSync(join(process.cwd(), "next.config.mjs"), "utf8");

    expect(config).toMatch(/outputFileTracingIncludes/);
    expect(config).toMatch(/"\/api\/v1\/\*\*\/\*":\s*\[\s*"\.\/public\/logo-pdf\.png"\s*\]/);
  });

  it("sin logo https usa la copia ligera", () => {
    expect(resolvePdfLogoSource(null)).toEqual(readFileSync(PDF_LOGO));
  });

  it("con logo https devuelve la URL sin tocarla", () => {
    const url = "https://storage.example.com/tenant-logo.png";

    expect(resolvePdfLogoSource(url)).toBe(url);
  });

  // Se incrusta una vez por página: su tamaño multiplica el peso del PDF.
  it("la copia ligera mide como máximo 320 px de ancho", () => {
    const png = readFileSync(PDF_LOGO);

    expect(png.readUInt32BE(16)).toBeLessThanOrEqual(320);
  });
});
