import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Each factory slot gets its own build/dev output dir, so two slots can run
  // `next dev` from one worktree without fighting over the .next dev lock.
  // Unset on Vercel, which builds into the default .next.
  distDir: process.env.FACTORY_SLOT ? `.next-s${process.env.FACTORY_SLOT}` : '.next',
}

export default nextConfig
