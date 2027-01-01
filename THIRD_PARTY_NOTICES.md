# Third-party notices

The desktop build uses [scripts/notices.mjs](scripts/notices.mjs) to collect
package names, versions, license identifiers and available license texts from
the staged production dependencies. Run `pnpm run stage` to generate
`dist/production-pi/THIRD-PARTY-NOTICES.txt`.

The packaged application includes this file under
`resources/runtime/THIRD-PARTY-NOTICES.txt`. Electron and Chromium license
files are distributed alongside the application executable.

Notices for the previous desktop application remain with its
[archived source](https://github.com/mulehang6/mulehang-agent/blob/backup/KMP/THIRD_PARTY_NOTICES.md).
