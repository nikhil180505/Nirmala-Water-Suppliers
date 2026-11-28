/** @type {import('next').NextConfig} */
const nextConfig = {
  // Vercel builds its own deployment output. Standalone mode is only needed
  // for the optional self-hosted Docker image.
  ...(process.env.VERCEL ? {} : { output: "standalone" }),
  images: {
    unoptimized: true,
    remotePatterns: [
      // Tanker photos are served from Cloudinary (backend Step 7).
      { protocol: "https", hostname: "res.cloudinary.com" },
    ],
  },
};

export default nextConfig;
