import type { NextConfig } from "next";

const config: NextConfig = {
  serverExternalPackages: ["better-sqlite3"],
  poweredByHeader: false,
  // Пока развиваем один интерфейс — кокпит; /dot отключён.
  async redirects() { return [{ source: "/dot", destination: "/", permanent: false }]; },
};

export default config;
