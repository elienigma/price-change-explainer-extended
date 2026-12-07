# Operating the supplier portal

Use the installer for a single workstation or the README's Docker command for a shared service. For Docker, bind the external reverse proxy to HTTPS and set HTTPS_ONLY=1. Preserve the setup token privately. Compose binds the application to loopback by default. Mount real export and company directories read-only before selecting their container paths. The bundled sample works immediately.

Set DATA_DIR to the portal state directory when running operator scripts. The Windows shortcut uses %APPDATA%\RandicorSupplierPortal\Data. Compose uses /app/state. The source default is ./state. Keep these folders private to the service account. Settings include the provider credential. Rotate it in Administrator → Settings, test the replacement, then revoke the previous credential. An OPENAI_API_KEY environment override takes precedence.

Create individual supplier, manager and procurement accounts in administration. Disabling an account prevents its existing sessions from authorizing requests. Five consecutive failed logins lock an account for 15 minutes. In-app history and the review queue provide notifications.

## Backup and recovery

Run `node scripts/backup.mjs C:\Backups\portal-20261207.sqlite` in the source directory with DATA_DIR set. VACUUM INTO creates a consistent snapshot and requires a new filename. Also copy settings.json into private encrypted backup storage. Back up before importing a replacement catalogue. Take backups daily and retain 30 days under restricted access.

For restore, stop the instance. Preserve the original data directory and restore into a new empty directory. Copy the backup as portal.sqlite and the corresponding settings.json alongside it. Point DATA_DIR or the volume at that directory. Start the instance, open /api/health, sign in and check a known submission and its audit history. The automated restore test reopens an independent copy and checks the original approved reason.

## Service and incident checks

Use `docker compose logs portal`, `docker compose stop` and `docker compose up -d` for logs, stop and start. On Windows, exit the bundled node.exe process from the install directory before changing the files. Relaunch from Start. A healthy /api/health returns app=ready and database=true. For SQL errors, check free space and write access, preserve the database including WAL sidecars, then restore a verified backup if needed. Avoid recreating state over the failing copy.

When the AI provider is unavailable the comparison stays interactive and a source-based answer takes over after two bounded attempts. Check server connectivity, provider permissions and the configured model. Per-user throttling allows five explanations per minute. The service reserves one US cent per attempt and caps the day at twenty reservations (UTC). Prompts above the bounded input size use the local summary. Request IDs identify failures without logging authentication bodies.

## Data handling

Collect only account name, business email, role and supplier association. Restrict account and approval access by job, document the processing purpose when onboarding suppliers and provide an administrator contact for access or correction. Ask suppliers to omit personal information from reasons because these statements may go to the model provider. Review inactive accounts quarterly. A proposed company retention schedule is 12 months after deactivation for account identifiers and seven years for purchasing evidence, subject to the company's approved retention policy. An operator must perform the retention review and authorized archive or erasure. The application preserves an append-only business audit trail.

