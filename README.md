# Next.js CMS

The CMS reads and writes the existing Laravel MySQL database. It uses the Laravel content, users, roles, permissions, menus, and AI settings tables. Next.js login verifies the existing Laravel password hashes and stores its sessions separately. Sign in again after switching from the Laravel admin or from a deployment using Better Auth.

## Run locally

Copy `.env.example` to `.env.local` for a new checkout. Set `DATABASE_URL` to a `mysql://` connection URL, or fill `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, and `DB_PASSWORD`. A nonempty `DATABASE_URL` takes precedence. Set `DB_SSL=true` for a remote server with TLS and set `DB_SSL_CA` if the server uses a private CA.

Point the connection at your Laravel MySQL database or a staging copy. Run the setup once with a MySQL account that can create tables and reference `users.id`:

```powershell
npm ci
npm run db:migrate
npm run dev -- --hostname localhost --port 3002
```

Open `http://localhost:3002/login` and sign in with a Laravel account. Keep `CMS_URL` matched to the URL you use in the browser.

The setup script creates the three `next_cms_*` tables for sessions, rate limits, and Blob redirects. It can be rerun. Existing Laravel records stay in place. The old PostgreSQL migrations in `drizzle/` are historical.

## Deploy on Vercel

Use the Next.js preset and Node.js 22. Set the project root to the directory containing this `package.json`. Run `npm run db:migrate` against the target Laravel database before the first deploy. The deployed app can use a separate MySQL user with only the read and write permissions it needs.

In **Project → Settings → Environment Variables**, configure these values for the deployment environment:

| Variable | Production value |
| --- | --- |
| `DB_HOST` | `mysql.upsense.co.id` |
| `DB_PORT` | `3306` |
| `DB_DATABASE` | `cms_upsense` |
| `DB_USERNAME`, `DB_PASSWORD` | Credentials for the dedicated CMS MySQL user |
| `DB_SSL` | `true` for a remote database with TLS |
| `CMS_URL` | `https://cms.upsense.co.id` when that domain points to the Vercel project |
| `LARAVEL_APP_KEY` | Existing Laravel `APP_KEY` when using the shared encrypted AI configuration |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob token for uploads and imported media |
| `AI_PROVIDER_ORIGINS` | Comma-separated HTTPS origins for permitted AI providers |

If you set the `DB_*` variables, remove the old PostgreSQL `DATABASE_URL` from Vercel. The app accepts a MySQL `DATABASE_URL` as an alternative. It also accepts `BETTER_AUTH_URL` as a fallback for older environments. With `CMS_URL` and `BETTER_AUTH_URL` absent, a Vercel deployment can derive its origin from `VERCEL_URL`.

Use a staging copy of MySQL and a separate Blob store for Preview. Ensure MySQL is reachable from the Vercel environment. Then redeploy and verify `/login`, `/internal/dashboard`, and a public API endpoint such as `/api/services`.

## Media and AI

To keep existing Laravel storage paths working after the domain is switched, copy the files from the Laravel storage directory into Vercel Blob and verify the mappings. For absolute Laravel storage URLs, set `LEGACY_MEDIA_ORIGIN` to the original Laravel origin for the migration command.

```powershell
npm run blob:migrate -- copy <laravel-storage-directory>
npm run blob:migrate -- check
```

The media utility stores redirects in `next_cms_media_redirects` and skips files with the same checksum. The `/storage/...` route resolves those paths to Blob. If you need both deployments to serve the same media during cutover, run the copy before moving the domain.

Enter AI provider credentials at `/internal/system-config` with `user.manage`. The CMS uses Laravel's AES-256-CBC encryption with the original application key to read and write `ai_configs.api_key`. The provider URL must match an allowed HTTPS origin.

## Snapshots and verification

Run these commands against the intended database:

```powershell
npm run --silent db:export -- content > cms-content-export.json
npm run --silent db:export -- access > cms-access-export.json
npm run --silent db:export -- ai > cms-ai-export.json
```

Access and AI exports contain password hashes or provider credentials. Store them securely. The matching `db:import`, `db:import-access`, and `db:import-ai` commands restore snapshots on an isolated database. The content and access `replace` modes delete and restore existing rows and are unnecessary when connecting to the original Laravel database.

Run `npm run typecheck` and `npm run build`. To run the MySQL integration suite after building, set `CMS_TEST_DATABASE_URL` to a dedicated test server with permission to create and drop temporary databases, then run `npm test`. The suite creates its own databases with the Laravel table definitions and synthetic records.
