# Developer guide

Use Node.js 24 and npm from the Scenario 2 directory. The project runs on Windows and Linux. The standalone installer includes Node.

~~~powershell
Copy-Item .env.example .env
npm ci
npx playwright install chromium
npm run lint
npm run typecheck
npm run build
npm test
node --env-file=.env .output/server/index.mjs
~~~

Open http://localhost:3000. The test suite creates isolated SQLite databases, chooses temporary passwords and runs a local provider stand-in. On Linux CI, install Chromium with `npx playwright install --with-deps chromium`. Set `RECORD_DEMO=1` when running the browser test to record the demonstration.

| Change | File |
| --- | --- |
| Pages, labels and status messages | app/app.vue |
| Authentication, role permissions, decisions and CSV | server/api/[action].js |
| Schema v1, decimal arithmetic and BOM comparison | lib/store.mjs |
| SAP/Excel parsing | lib/raw.mjs |
| Prompt, model choices and response validation | lib/themes.mjs |
| Audit and provider quotas | server/api/[action].js |
| Desktop launch and installer | installer/start.ps1 and installer/portal.iss |

To refresh a catalogue, run `node scripts/import.mjs "../exports" "../company_files"`. It reads six SAP exports and historical Excel BOMs. Repeat imports replace the catalogue atomically and retain user history. The optional Scenario 1 adapter reads the project's processed CSV tables via `node scripts/catalogue.mjs ../price-change-explainer/data/processed`. Set DATA_DIR for the intended instance first.

The one-product sample can be regenerated using `python sample_data/make_sample.py ../exports ../company_files` and `node scripts/catalogue.mjs ../price-change-explainer/data/processed 200001`. The sample excludes the other eleven finished products. The raw sample folders also work in the first-run importer.

Build the Windows installer after the production build with Inno Setup 6 or 7. In PowerShell, run `& "C:\Program Files\Inno Setup 7\ISCC.exe" "/DNodeExe=$((Get-Command node.exe).Source)" installer/portal.iss`. The output goes to dist. CI runs on pushes and pull requests. The Windows workflow builds a release attachment on version tags. Work on a feature branch, run the local checks and review the diff before merging. Keep real exports, keys, application state and installer binaries outside Git.

