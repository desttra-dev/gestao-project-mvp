import type { NextConfig } from "next";
import path from "path";

const securityHeaders = [
  { key: 'X-Frame-Options',           value: 'DENY' },
  { key: 'X-Content-Type-Options',    value: 'nosniff' },
  { key: 'X-DNS-Prefetch-Control',    value: 'on' },
  { key: 'Referrer-Policy',           value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy',        value: 'camera=(), microphone=(), geolocation=()' },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
]

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(__dirname),
  },
  // O build host da Hostinger reporta dezenas de CPUs (ex: 58), mas o container
  // só suporta poucas threads de verdade — sem isso o build trava com
  // "OS can't spawn worker thread: Resource temporarily unavailable".
  experimental: {
    cpus: 2,
    // Arquivos enviados pelo WhatsApp (até 16 MB) passam por aqui a caminho do CRM
    proxyClientMaxBodySize: '20mb',
  },
  // Arquivos de tela do CRM (as páginas passam pelo proxy.ts, que confere o login)
  async rewrites() {
    const crm = process.env.CRM_ORIGEM || 'https://educacrm.desttra.com'
    return [{ source: '/crm-static/:path+', destination: `${crm}/crm-static/:path+` }]
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
    ]
  },
}

export default nextConfig;
