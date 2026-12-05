/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.WORKBENCH_DESKTOP === '1' ? '.next-desktop' : '.next',
  devIndicators: false,
  webpack: (config) => {
    // Fix Monaco Editor webpack issues
    config.resolve.alias = {
      ...config.resolve.alias,
    };
    return config;
  },
};

export default nextConfig;
