# Next.js CMS

This app serves the Laravel content and authentication APIs, the admin dashboard, content publication, image uploads, AI settings, blog draft generation, and access administration. The original API domain stays on Laravel until cutover.

## Restart the local CMS on Windows

Run these commands in separate PowerShell windows from `next-cms`. The existing `.env.local` points to this database and keeps the key that decrypts the imported AI configuration.

```powershell
$cmsDb = Join-Path $env:LOCALAPPDATA 'Upsense\cms-nextjs-local\postgres'
node node_modules/@electric-sql/pglite-socket/dist/scripts/server.js --db $cmsDb --host 127.0.0.1 --port 55432 --extensions unaccent --max-connections 12
```

```powershell
node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3002
```

Open `http://127.0.0.1:3002/login` and sign in with an imported Laravel account. Direct uploads require a Blob token in `.env.local`.

## Publish and export from Next.js

Open **Artikel blog**, **Studi kasus**, or **Layanan** from the dashboard. Save new content before publishing. Blog and case study publication sets the publication timestamp if it is empty. Pulling an item back to draft or archiving it hides it from the public API. Activate a service to include it in the service API.

Run exports from `next-cms` after setting `DATABASE_URL` to the source database:

```powershell
npm run --silent db:export -- content > cms-content-export.json
npm run --silent db:export -- access > cms-access-export.json
npm run --silent db:export -- ai > cms-ai-export.json
```

The export kinds work with `db:import`, `db:import-access`, and `db:import-ai` respectively. Content exports include the Blob URL mappings. The files referenced by those mappings must remain reachable. Access and AI exports contain password hashes or decrypted provider keys, so store them securely. The PHP export scripts below read from the old database for the final Laravel snapshot.

## Preview on Vercel

Set the project root to `next-cms` and use the Next.js preset and Node.js 22. Set `DATABASE_URL` to a separate Neon PostgreSQL database for Preview. Run the database migration separately with a role that can create the `unaccent` extension before starting the app. Set a random `BETTER_AUTH_SECRET` of at least 32 characters per environment and set `BETTER_AUTH_URL` to the CMS origin. Preview can use Vercel's `VERCEL_URL` as its fallback origin.

## Import a content snapshot

From the Laravel repo root in PowerShell:

```powershell
$cmsSnapshot = php -d xdebug.mode=off scripts/export-cms-content.php
if ($LASTEXITCODE -ne 0) { throw "CMS export failed" }
$cmsSnapshot | Set-Content -Encoding utf8NoBOM next-cms/cms-export.json
Set-Location next-cms
npm ci
npm run db:migrate
npm run db:import -- replace cms-export.json
```

Set `DATABASE_URL` to the intended target before running the database commands. The import replaces all content and categories in that target in one transaction. Use a separate Preview database for rehearsals. Take the final snapshot with Laravel admin writes paused. The export includes image references and the blog AI workspace. Accounts, sessions, AI credentials, and the image files are migrated separately.

## Import existing Laravel accounts and access

Set the target `DATABASE_URL`, apply `npm run db:migrate` from `next-cms`, then run this from the Laravel repo root in PowerShell:

```powershell
$cmsAccess = php -d xdebug.mode=off scripts/export-cms-access.php
if ($LASTEXITCODE -ne 0) { throw "CMS access export failed" }
Set-Location next-cms
$cmsAccess | npm run db:import-access -- replace
Remove-Variable cmsAccess
```

The import replaces Next.js accounts, grants, menus, and sessions in one transaction. It uses existing Laravel bcrypt hashes and preserves numeric user IDs in API responses. Run it against an isolated target before cutover. Use a current snapshot to restore menus, since older snapshots without menu records restore an empty menu catalog. Treat the export as sensitive because it contains password hashes. Existing Laravel browser sessions require signing in again on Next.js.

If accounts and permissions are already migrated, pipe the snapshot to `npm run db:import-access -- menus` to add the initial menu catalog while preserving accounts and sessions. This mode requires an empty menu catalog and matching IDs and slugs for the roles and permissions referenced by the menus.

Manage roles and permissions at `/internal/roles` and `/internal/permissions` with `user.manage`. Manage the dashboard menu at `/internal/menus` with `menu.manage`. Menu visibility follows active status, assigned roles, and required permissions. Any signed-in user can change their own password at `/internal/password` by confirming their current password. Existing sessions stay signed in after a password change.

`/login` and `/internal/dashboard` use the same Better Auth session as `/api/auth/login`, `/api/auth/me`, and `/api/auth/logout`. The dashboard checks `dashboard.view` on the server. Clients should keep and resend cookies from the auth responses. Auth is configured for the CMS origin.

## Verify the API

Run `php artisan test --filter=ApiContractTest` from the Laravel repo root. From `next-cms`, run `npm run build` and `npm test`. The Next.js test starts a local production HTTP server against temporary PGlite PostgreSQL and compares its status and JSON against the same Laravel response fixture.

MySQL and PostgreSQL use different collations. PostgreSQL uses case-insensitive, accent-insensitive matching for content filters. Check ordering for your production data before switching the API domain.

## Migrate images

Connect a public Vercel Blob store to the matching environment and set `BLOB_READ_WRITE_TOKEN`. Use a separate store for Preview. Set `LEGACY_MEDIA_ORIGIN` to the old Laravel origin when the content contains absolute `/storage/...` URLs.

From `next-cms`, after importing the content snapshot:

```powershell
npm run blob:migrate
npm run blob:migrate -- check
```

The first command copies images from `../storage/app/public`. Use `npm run blob:migrate -- copy <directory>` for a storage backup at a different path. Both commands exit with an error and list any referenced storage paths that have no mapping. Restore missing source files under their original relative paths and rerun the copy. The copy skips previously imported files with the same checksum.

At cutover, route the old CMS host's `/storage/...` URLs to this app. Next.js redirects those paths to Blob and preserves the legacy image field formats in API responses. Public images may be cached after upload. The admin image page lets editors update blog covers, case study images, and service icons. It uploads the bytes directly from the browser to Blob and then attaches the object to the content record.

## Configure AI

Set `CMS_AI_KEY` to a random 32-byte value encoded in Base64. Use a separate key per environment and retain it across deployments. Set `AI_PROVIDER_ORIGINS` to a comma-separated list of the HTTPS origins permitted to receive AI requests. It defaults to `https://api.openai.com`. Keep the provider's API path, such as `/v1`, in the model settings.

Add credentials in `/internal/system-config` with `user.manage`, or import the existing configuration after applying the migration. From the Laravel repo root in PowerShell:

```powershell
$cmsAiSnapshot = php -d xdebug.mode=off scripts/export-cms-ai.php
if ($LASTEXITCODE -ne 0) { throw "CMS AI export failed" }
Set-Location next-cms
$cmsAiSnapshot | npm run db:import-ai
Remove-Variable cmsAiSnapshot
```

The export contains decrypted API keys. Pipe it into the importer and keep it out of files and logs. The importer encrypts the keys with `CMS_AI_KEY`. The settings page returns model names and provider URLs only.

Editors with `blog.manage` can generate and review blog drafts at `/internal/blog-posts/create`. Saving creates an unpublished draft. The local integration tests use simulated Blob and AI provider endpoints. Verify a browser upload and a provider response in the target Preview environment before moving production traffic.
