// The global setup of `pnpm conformance`: it starts the two Python servers on free ports, and
// stops them at the end. They are the server of python/dovetail-sync/conformance/server.py and
// the Django project of python/dovetail-django/conformance/.
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { join } from 'node:path'
import type { TestProject } from 'vitest/node'

declare module 'vitest' {
  export interface ProvidedContext {
    /** The base URL of the routes of the Python server: `/ws`, `/sse`, `/socket.io` and the rest. */
    pythonUrl: string
    /** The same for the Django project, with the channel layer, the cache and the ORM. */
    djangoUrl: string
  }
}

const READY_MS = 60_000

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address()
      probe.close(() => resolve(typeof address === 'object' && address ? address.port : 0))
    })
  })
}

async function start(
  name: string,
  folder: string,
): Promise<{ url: string; stop: () => Promise<void> }> {
  const port = await freePort()
  const root = join(import.meta.dirname, '../../../..')
  const cwd = join(root, 'python', folder)
  // The virtual environment is out of the tree, as in python/check.sh.
  const venv = join(root, 'node_modules/.cache/dovetail-python', folder, 'venv')
  const python = spawn('uv', ['run', '--frozen', 'python', 'conformance/server.py', String(port)], {
    cwd,
    env: { ...process.env, UV_PROJECT_ENVIRONMENT: venv },
    stdio: ['ignore', 'inherit', 'inherit'],
  })
  const exited = new Promise<void>(resolve => python.once('exit', () => resolve()))
  const stop = async () => {
    if (python.exitCode === null) python.kill('SIGTERM')
    await exited
  }
  const deadline = Date.now() + READY_MS
  for (;;) {
    if (python.exitCode !== null) throw new Error(`conformance: the ${name} server stopped`)
    try {
      // The notification route answers 401 with no token: the server is up.
      if ((await fetch(`http://127.0.0.1:${port}/dovetail/notifications`)).status === 401) break
    } catch {
      // Not ready yet.
    }
    if (Date.now() > deadline) {
      await stop()
      throw new Error(`conformance: the ${name} server did not start in ${READY_MS} ms`)
    }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  return { url: `http://127.0.0.1:${port}/dovetail`, stop }
}

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const python = await start('Python', 'dovetail-sync')
  let django
  try {
    django = await start('Django', 'dovetail-django')
  } catch (error) {
    await python.stop()
    throw error
  }
  project.provide('pythonUrl', python.url)
  project.provide('djangoUrl', django.url)
  return async () => {
    await Promise.all([python.stop(), django.stop()])
  }
}
