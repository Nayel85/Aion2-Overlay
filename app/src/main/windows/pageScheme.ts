/**
 * The windows' pages, from two sites. Chromium keeps all the pages of a site in one renderer
 * process (index.ts switches `process-per-site` on): every overlay's page is a `file://` one, so the
 * overlays share one process, some 25 MB less a window than one each (2026-12-01: ten overlays took
 * 270 MB in all, against 540 MB). The dashboard and the windows watching the screen (Map V2, the
 * game's minimap) are heavier: they are served from `nayel://app/` instead, a site of their own, so
 * they keep their own process, and the overlays are never held up by them nor lost with them.
 */
import { net, protocol } from 'electron'
import { join, normalize, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

export const PAGE_SCHEME = 'nayel'

/** The pages served from `nayel://app/`, in their own process. */
const OWN_PROCESS = new Set(['panel', 'gamemap', 'minimapvision'])

/** Registered before the app is ready, with the other schemes (Electron takes them in one call). */
export const PAGE_SCHEME_PRIVILEGES: Electron.CustomScheme = {
  scheme: PAGE_SCHEME,
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
}

const rendererDir = (): string => join(__dirname, '../renderer')

/** Once ready: `nayel://app/<path>` is the renderer's file at that path, nothing outside it. */
export function startPageScheme(): void {
  protocol.handle(PAGE_SCHEME, (req) => {
    const root = rendererDir()
    const file = normalize(join(root, decodeURIComponent(new URL(req.url).pathname)))
    if (!file.startsWith(root + sep)) return new Response(null, { status: 404 })
    return net.fetch(pathToFileURL(file).href)
  })
}

/** The URL a packaged window loads its route from: its own site for the heavy ones, else a file. */
export function pageUrl(route: string): { url: string } | { file: string; hash: string } {
  return OWN_PROCESS.has(route) ? { url: `${PAGE_SCHEME}://app/index.html#/${route}` } : { file: join(rendererDir(), 'index.html'), hash: `/${route}` }
}
