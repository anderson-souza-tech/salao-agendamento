import { execSync } from 'node:child_process';
import { TEST_URL } from '../playwright.config';

export default function globalSetup() {
  const env = { ...process.env, DATABASE_URL: TEST_URL };
  execSync('npx prisma migrate deploy', { env, stdio: 'pipe' });
  execSync('npx tsx e2e/reset.ts', { env, stdio: 'pipe' });
  execSync('npx tsx prisma/seed.ts', { env, stdio: 'pipe' });
}
