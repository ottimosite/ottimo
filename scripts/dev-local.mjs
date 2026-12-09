import { spawn } from 'node:child_process'

const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const npxCommand = process.platform === 'win32' ? 'npx.cmd' : 'npx'

// netlify-cli is a devDependency, so npx resolves the installed binary
// instead of downloading one (no --yes, no network fetch on every start).
const children = [
  spawn(npmCommand, ['run', 'dev:vite', '--', '--host', '127.0.0.1', '--port', '5173'], {
    stdio: 'inherit',
    // OTTIMO_LOCAL_AUDIT switches the functions to the in-process engine;
    // VITE_LOCAL_AUDIT tells the client the audit runs on this machine,
    // so the run page can say it stops when local dev stops.
    env: { ...process.env, OTTIMO_LOCAL_AUDIT: 'true', VITE_LOCAL_AUDIT: 'true' },
    shell: process.platform === 'win32',
  }),
  spawn(npxCommand, ['netlify', 'functions:serve', '--port', '9999'], {
    stdio: 'inherit',
    env: { ...process.env, NETLIFY_DEV: 'true' },
    shell: process.platform === 'win32',
  }),
]

let shuttingDown = false

/**
 * Kill a child process. On Windows the children are shells (cmd.exe)
 * wrapping npm/npx, so killing the shell alone leaves the real process
 * behind — the functions server stays orphaned on :9999 after Ctrl+C.
 * taskkill /T kills the whole tree, including the server itself.
 */
const killChild = (child) => {
  if (child.killed || child.pid === undefined) return
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  } else {
    child.kill('SIGTERM')
  }
}

const shutdown = (code = 0) => {
  if (shuttingDown) return
  shuttingDown = true

  for (const child of children) {
    killChild(child)
  }

  setTimeout(() => process.exit(code), 250)
}

for (const child of children) {
  child.on('error', (error) => {
    console.error(error)
    shutdown(1)
  })

  child.on('exit', (code, signal) => {
    if (!shuttingDown && (code ?? 0) !== 0) {
      console.error(`Local development process exited with code ${code ?? 'unknown'}${signal ? ` (${signal})` : ''}.`)
      shutdown(code ?? 1)
    }
  })
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))
