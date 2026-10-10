import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // the shared domain package ships compiled JS; only enums/types are used here
  transpilePackages: ['@nava/domain'],
};

export default nextConfig;
