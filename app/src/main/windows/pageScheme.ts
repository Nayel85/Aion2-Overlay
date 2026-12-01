/**
 * The windows' pages, from two sites. Chromium keeps all the pages of a site in one renderer
 * process (index.ts switches `process-per-site` on): every overlay's page is a `file://` one, so the
 * overlays share one process, some 25 MB less a window than one each (2026-12-01: ten overlays took
 * 270 MB in all, against 540 MB). The dashboard and the windows watching the screen (Map V2, the
 * game's minimap) are heavier: they are served from `nayel://` instead, so they keep processes of
 * their own, and the overlays are never held up by them nor lost with them. Two of them: the
 * dashboard (`nayel://app/`) is opaque, and a transparent window sharing a process with an opaque one
 * is painted white (the game's minimap under a white box, 2026-12-01), so the screen watchers, over
 * the game, have theirs (`nayel://vision/`).
 */
import { net, protocol } from 'electron'
import { join, normalize, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

export const PAGE_SCHEME = 'nayel'

/** The pages served from `nayel://`, by the site (the process) each is in. */
const OWN_PROCESS: Record<string, string> = { panel: 'app', gamemap: 'vision', minimapvision: 'vision' }

/** Registered before the app is ready, with the other schemes (Electron takes them in one call). */
export const PAGE_SCHEME_PRIVILEGES: Electron.CustomScheme = {
  scheme: PAGE_SCHEME,
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
}

const rendererDir = (): string => join(__dirname, '../renderer')

/** Once ready: `nayel://<site>/<path>` is the renderer's file at that path, nothing outside it. */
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
  const site = OWN_PROCESS[route]
  return site ? { url: `${PAGE_SCHEME}://${site}/index.html#/${route}` } : { file: join(rendererDir(), 'index.html'), hash: `/${route}` }
}
