/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  // The dev badge covers the account menu in screenshots.
  devIndicators: false,
  // Custom graders are hidden (2026-12-25); pages, API and past results are kept.
  async redirects() {
    return [{ source: "/graders/:path*", destination: "/", permanent: false }];
  },
};

export default nextConfig;
