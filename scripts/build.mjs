/**
 * Self-contained build for @dsh-external/dsh-diff-review.
 * Runs on every `npm install` (git dependency `prepare`) and on demand
 * (`npm run build`). No DSH source checkout required.
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const bin = name => join(root, 'node_modules', '.bin', process.platform === 'win32' ? `${name}.cmd` : name)

function run(command, args) {
  const result = process.platform === 'win32'
    ? spawnSync(process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', [command, ...args].join(' ')], { cwd: root, stdio: 'inherit' })
    : spawnSync(command, args, { cwd: root, stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

if (!existsSync(bin('tsc')) || !existsSync(bin('tsdown'))) {
  console.log('=== Installing dev dependencies (npm, scripts ignored) ===')
  run('npm', ['install', '--ignore-scripts', '--legacy-peer-deps', '--no-audit', '--no-fund'])
}

console.log('=== Compiling host (tsc) ===')
run(bin('tsc'), ['-p', 'tsconfig.json'])

console.log('=== Bundling client (tsdown) ===')
run(bin('tsdown'), ['-c', 'tsdown.config.ts'])

console.log('=== Build complete ===')
