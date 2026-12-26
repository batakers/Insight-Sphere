/**
 * Header keamanan untuk semua halaman (dipasang di next.config.mjs).
 *
 * `imageHosts`: isi env `IMAGE_HOSTS`, sama dengan di backend (`core/images.py`).
 * Foto dari host lain tidak dimuat, supaya pemiliknya tidak bisa mencatat IP dan
 * jam kerja pegawai. Skrip belum dibatasi: Next menulis skrip di dalam halaman,
 * dan itu butuh nonce per permintaan.
 */
export function securityHeaders(imageHosts = "") {
  const hosts = imageHosts.split(",").map((host) => host.trim()).filter(Boolean);
  const bad = hosts.find((host) => !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host));
  if (bad) throw new Error(`IMAGE_HOSTS berisi host yang tidak sah: ${bad}`);
  const policy = [
    ["img-src 'self' data: blob:", ...hosts.map((host) => `https://${host}`)].join(" "),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  return [
    { key: "Content-Security-Policy", value: policy.join("; ") },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "same-origin" },
  ];
}
