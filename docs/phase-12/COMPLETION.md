# Phase 12 - Windows packaging and the PWA production release

## The PWA

**Manifest.** `apps/web/public/manifest.webmanifest` now carries an id, a relative start
url and scope, standalone display, theme and background colours, and four icons: the SVG
mark, a 192px PNG, a 512px PNG and the same 512 as maskable. An `apple-touch-icon` is
linked from the document head. All of them are generated from `icon.svg` with ImageMagick,
so they cannot drift from the mark.

**Service worker.** A small Vite plugin (`offlineWorker` in `apps/web/vite.config.ts`)
writes `sw.js` at build time. It precaches `index.html`, the manifest, the icons and every
emitted JS and CSS asset, and names its cache after a hash of that file list, so the next
deploy retires the old cache on activate. Navigations go network-first with the cached
shell as the fallback; other same-origin GETs are cache-first with a network fill.
Registration happens only in production builds served over http(s), so the desktop app
under `file://` never registers one.

**Proof on the live site** (`offline-check.mjs`, exit 0):

| check | result |
| --- | --- |
| worker registered | yes, scope `https://mahmoud-gala-dev.github.io/noto/` |
| worker controlling the page | yes |
| cache contents | `noto-8394a85dbccd`, 20 entries, includes `index.html` and the JS bundle |
| network fully off, then reload | the app boots and shows the saved document |
| console errors | none |

Named limits: there is no in-app install prompt (the browser's own install affordance is
the only entry point), and there is no background sync - queued operations wait for the
next drain, which is Phase 10 work.

## Windows packaging

**Configuration** in `apps/desktop/package.json`: appId `com.noto.notes`, productName
NOTO, asar on, `dist/**` as the app files, the web build copied into `resources/web`
through `extraResources`, an NSIS target (per-user, directory choice, desktop and start
menu shortcuts) and a portable target, both x64, both named
`NOTO-<version>-<arch>.<ext>`.

**Packaged path.** `main.ts` used to load the web build from a path relative to the main
bundle, which only works unpackaged. It now loads `resources/web/index.html` when
`app.isPackaged`, and the unpackaged path otherwise. The desktop app was rebuilt and
booted after that change and renders normally (screenshot in the report).

**Build pipeline.** `.github/workflows/windows-release.yml` builds the installer on
`windows-latest` on a `v*` tag or by manual dispatch: install, typecheck, test, build the
desktop bundle, run electron-builder for NSIS and portable, upload the artifacts.

**Named limit, and it is the important one: no Windows installer was produced on this
machine.** Two environmental blockers, not configuration ones:

1. This sandbox's package store serves a broken `ajv` (`dist/runtime` is empty, so
   electron-builder dies before it reads any config).
2. There is no wine here, and electron-builder needs it for `rcedit`, which writes the
   icon and version metadata into the executable.

The workflow on a Windows runner has neither problem. It has not run yet, so the installer
is configured and wired, not built.
