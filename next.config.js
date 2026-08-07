const nextConfig = {
  output: 'standalone',
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: 'https', hostname: 'avatars.githubusercontent.com', pathname: '/**' },
    ],
  },
  // Renamed from experimental.serverComponentsExternalPackages in Next 15
  serverExternalPackages: ['mongodb', '@tavily/core', 'rss-parser', 'emergentintegrations'],
  webpack(config, { dev, isServer }) {
    if (dev) {
      // Reduce CPU/memory from file watching
      config.watchOptions = {
        poll: 2000, // check every 2 seconds
        aggregateTimeout: 300, // wait before rebuilding
        ignored: ['**/node_modules'],
      };
    }
    if (isServer) {
      // Force these (and their transitive deps) to be require()'d natively by Node at runtime
      // instead of webpack-bundled. serverExternalPackages alone doesn't cover the instrumentation.ts
      // compilation pass for nested deps like rss-parser -> xml2js -> sax, which need real Node
      // core modules (http/https/stream/timers) that webpack's bundler fails to resolve for them.
      const extraExternals = ['@tavily/core', 'rss-parser', 'xml2js', 'sax', 'emergentintegrations'];
      const existing = config.externals;
      const existingArray = Array.isArray(existing) ? existing : existing ? [existing] : [];
      config.externals = [...existingArray, ...extraExternals];
    }
    return config;
  },
  onDemandEntries: {
    maxInactiveAge: 10000,
    pagesBufferLength: 2,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "ALLOWALL" },
          { key: "Content-Security-Policy", value: "frame-ancestors *;" },
          { key: "Access-Control-Allow-Origin", value: process.env.CORS_ORIGINS || "*" },
          { key: "Access-Control-Allow-Methods", value: "GET, POST, PUT, DELETE, OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "*" },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
