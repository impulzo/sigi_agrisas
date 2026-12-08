/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  experimental: {
    // Los PDF leen el logo del disco en el servidor y `public/` no viaja en el bundle.
    outputFileTracingIncludes: {
      "/api/v1/**/*": ["./public/logo-pdf.png"],
    },
  },
};

export default nextConfig;
