# Architecture

![Portal data flow](docs/architecture.png)

| Step | Implementation and boundary |
| --- | --- |
| Import | lib/raw.mjs reads costed BOM values, CS03 BOM quantities, purchasing conditions, MARA, LFA1, TCURR and last year's workbooks. It checks component and vendor references. The company price-list sheets remain examples for supplier submissions. |
| Supplier submission | app/app.vue posts to /api/submit. The server obtains the vendor from the authenticated session, validates item ownership and quote fields, and commits the submission and audit event together. |
| Review | A manager retrieves /api/queue and posts /api/decide with a decision reason. The transaction updates a pending row once and records the decision. Future-effective approvals stay out of earlier comparisons. |
| Procurement | /api/report calls lib/store.mjs. It normalizes each active vendor price to MYR per unit and checks the arithmetic mean against the SAP unit cost within the precision of the export. Approved vendor deltas are averaged across active vendors and applied to SAP’s higher-precision baseline. The entered amount is stored as decimal text. |
| Explanation | /api/explain passes submission IDs and reasons to lib/themes.mjs. The model can return only an allowed theme for each known ID. Amounts, dates, supplier names and original quotations come from local records. On failure the response uses those records directly. |
| SAP update | A manager downloads /api/export. An authorized SAP operator reviews effective dates, enters the approvals and exports a new snapshot for reconciliation. |

## Runtime layouts

From source or Compose, a browser connects to the Nuxt/Nitro production service on port 3000. Compose exposes it on host port 43820 by default. Docker persists /app/state in a named volume. The desktop shortcut starts bundled Node and the same Nitro output on loopback port 43821. It opens the default browser and keeps portal.sqlite and settings.json in the Windows user's roaming application-data folder. The server reads its API key from settings or the environment. The browser can supply a new key and never receives the stored key back.

## Access

| Caller | Routes under /api |
| --- | --- |
| Anonymous | health, session, login. First-run setup, browse and testkey require local access or the operator token. Native folder browsing additionally requires local Windows access. |
| Authenticated user | session, logout |
| Administrator | accounts, create, disable, settings, testkey |
| Supplier | items, submit, history (own vendor only) |
| Item manager | queue, decide, export |
| Procurement | products, report, explain |

The API checks roles on every protected request. Passwords use bcrypt. Sessions use random tokens and store their hashes. Request IDs appear in response headers and structured console records. Supplier text renders as escaped Vue text. Set HTTPS_ONLY=1 behind the TLS endpoint. Browser sessions expire after eight hours.

