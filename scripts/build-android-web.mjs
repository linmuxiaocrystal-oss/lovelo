import { spawnSync } from 'node:child_process';

const viteBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const res = spawnSync(viteBin, ['vite', 'build'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: {
    ...process.env,
    CAPACITOR_LOCAL: '1',
    NATIVE_API_ORIGIN: process.env.NATIVE_API_ORIGIN || 'https://ovochat.xyz',
    BASE_PATH: process.env.BASE_PATH || '/lovelo',
  },
});

if (res.error) {
  console.error(res.error);
  process.exit(1);
}
process.exit(res.status ?? 0);
