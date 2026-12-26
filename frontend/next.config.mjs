import path from "node:path";
import { fileURLToPath } from "node:url";
import { securityHeaders } from "./security-headers.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
    outputFileTracingRoot: __dirname,
    // Di versi Next.js 15+ dan 16, allowedDevOrigins bukan berada di dalam experimental
    allowedDevOrigins: ["192.168.*.*", "localhost", "127.0.0.1"],
    devIndicators: false,
    async headers() {
        return [{ source: "/:path*", headers: securityHeaders(process.env.IMAGE_HOSTS) }];
    },
    // R3: satu halaman /login untuk semua peran. Alamat portal lama dialihkan
    // permanen (308) dengan query-nya, sebelum halaman dirender (app/loading.tsx
    // membuat redirect() di dalam halaman hanya bisa menjawab 200 + meta refresh).
    // Daftarnya sama dengan LEGACY_LOGIN_SEGMENTS di src/app/lib/route-policy.ts.
    async redirects() {
        return [
            { source: "/login/select", destination: "/login", permanent: true },
            {
                source: "/login/:role(owner|cashier|admin|inventory_manager)",
                destination: "/login",
                permanent: true,
            },
        ];
    },
};

export default nextConfig
