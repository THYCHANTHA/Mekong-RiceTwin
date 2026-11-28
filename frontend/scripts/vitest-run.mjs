// Runs `vitest run [args]` from this project folder with an UPPER-CASE Windows drive letter.
//
// Why (Day 13, docs/evidence/day13/IMPLEMENTATION_NOTES.md): when Vitest was started from "d:\..." (lower-case drive letter, as a VS Code terminal does),
// it loaded its runtime under two differently-cased paths and EVERY test file failed at setup with "Vitest failed to find the current suite"; started from
// "D:\..." the same tests passed (reproduced 2 of 2 each way). Setting Vite's `root` did not help, because Node has already loaded Vitest by then, so the
// working directory is normalised before Vitest starts. Nothing else changes: same files, same options, same exit code. Elsewhere it is a plain pass-through.
import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..').replace(/^[a-z]:/, (d) => d.toUpperCase())
const bin = resolve(project, 'node_modules', 'vitest', 'vitest.mjs')
const r = spawnSync(process.execPath, [bin, 'run', ...process.argv.slice(2)], { cwd: project, stdio: 'inherit' })
process.exit(r.status ?? 1)
