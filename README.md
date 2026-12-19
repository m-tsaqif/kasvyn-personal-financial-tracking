# Kasvyn - Personal Financial Dashboard

[![License: MIT](https://img.shields.io/badge/License-MIT-6558D3.svg)](./LICENSE)

Private, mobile-friendly personal financial tracking application built with **Next.js 15 (App Router)**, **Supabase Free Tier (PostgreSQL + Private Storage)**, **Single-Owner Authentication**, **Google Drive Inbox Daily Sync**, **Gemini Grounded Receipt/PDF Extraction**, and multi-platform packaging for **Web (Vercel Hobby Free)**, **Windows Desktop (`.exe`)**, and **Android Mobile (`.apk`)**.

![Kasvyn Dashboard Preview](./docs/dashboard-preview.png)

---

## Architecture Highlights

- **Empty-Start Guarantee:** Launches with zero sample financial transactions, balances, budgets, goals, subscriptions, recurring items, rules, tags, or documents.
- **Durable Cloud Storage:** PostgreSQL (`transactions`, `tags`, `rules`, `settings`, `documents`) + Supabase Private Storage Bucket (up to 20 MB per file via direct signed uploads that bypass Vercel's 4.5 MB serverless body limit). Browser `localStorage` is never used as a source of truth.
- **Centralized Duplicate Protection:** Deterministic transaction fingerprint (`date|merchant|amount|account`) plus PostgreSQL `UNIQUE` constraint across manual entry, CSV import, document extraction, and Google Drive sync. Categorization rules run only after duplicate detection.
- **Automatic Recurring & Subscription Detection:** Pattern-verified detection (merchant normalization, cadence windows, amount variation limits, false-positive guard against weekly groceries, confidence tiers, calendar-aware next dates, Keep/Ignore controls).
- **Daily 08:00 WIB Google Drive Sync:** Read-only Service Account bridge for folder `Kasvyn Financial Inbox`, scheduled daily via `vercel.json` Cron (and optional `.github/workflows/daily-drive-sync.yml`), honoring `processedFileIds` and `driveResetAt`.
- **Multi-Platform Clients (`.exe` & `.apk`):** Single codebase wrapped cleanly via **Electron** (`desktop/`) for Windows `.exe` and **Capacitor** (`mobile/`) for Android `.apk`, including automated cloud build via `.github/workflows/build-apps.yml`.

---

## 1. Local Development Setup

```bash
npm install
npm run icons:generate
```

### Generate Owner Credentials & Secrets

```bash
npm run setup:auth
```

Copy `.env.example` to `.env.local` and paste the generated `OWNER_EMAIL`, `OWNER_PASSWORD_HASH`, `AUTH_SECRET`, and `CRON_SECRET`, along with your Supabase credentials.

### Configure Supabase Free Tier (No Credit Card Required)

1. Create a free project at [supabase.com](https://supabase.com) (recommended region: **Singapore `ap-southeast-1`**).
2. Open **Storage → New bucket** and create a **Private** bucket named `kasvyn-documents` *(if you already created another bucket name, just put that exact name in `SUPABASE_STORAGE_BUCKET` inside `.env.local`)*.
3. Copy your Supabase API credentials:
   - Open **Settings → Integrations → Data API** and copy **Project URL** into `SUPABASE_URL`.
   - Open **Settings → API Keys → Secret keys** and copy the `default` secret key (`sb_secret_...`) into `SUPABASE_SERVICE_ROLE_KEY`.
4. Copy your PostgreSQL connection URI into `DATABASE_URL`:
   - Click the green **Connect** button in the top bar (or **Get connected → Direct** on the Project Overview page).
   - Under **Connection String**, choose **Method: Transaction pooler** (port `6543`, IPv4- and Vercel-compatible).
   - Copy the URI, paste it into `DATABASE_URL`, and replace `[YOUR-PASSWORD]` with your Supabase database password (if forgotten, reset it under **Project Settings → Database**).
5. Initialize the schema (idempotent):
   ```bash
   npm run db:init
   ```
   *(Alternatively, paste `supabase/schema.sql` directly into the Supabase SQL Editor.)*

### Run Locally

```bash
npm run dev
```

Open `http://localhost:3000` and sign in with your owner email and password.

---

## 2. Optional Integrations (100% Free Tier)

### Forgot Password via Resend (Free Tier — 3,000 emails/month)
1. Create a free account at [resend.com](https://resend.com) using the **same email** as `OWNER_EMAIL`.
2. Open **API Keys → Create API Key** and copy it into `RESEND_API_KEY` in `.env.local` (and Vercel Environment Variables).
3. Keep `RESEND_FROM_EMAIL="Kasvyn <onboarding@resend.dev>"` (Resend allows sending directly to your own Resend account email without purchasing a domain).
4. Whenever you use **Forgot password?** on `/login`, Kasvyn sends a 15-minute one-time reset link; your new password hash is stored in Supabase PostgreSQL so it takes effect immediately everywhere.

### Google Gemini API (Grounded Receipt/PDF Extraction)
1. Get a free API key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
2. Add `GEMINI_API_KEY` to `.env.local` and Vercel Environment Variables.
3. Without it, uploaded images/PDFs are still safely stored in your private vault with status `review` (no data is ever guessed).

### Google Drive Inbox (`Kasvyn Financial Inbox`)
1. Create a folder in Google Drive named **`Kasvyn Financial Inbox`** and copy the Folder ID from its URL (`https://drive.google.com/drive/folders/<FOLDER_ID>`).
2. In [console.cloud.google.com](https://console.cloud.google.com):
   - Create a free project → enable **Google Drive API**.
   - Go to **IAM & Admin → Service Accounts** → create a service account → **Keys → Add Key → JSON**.
3. Share the `Kasvyn Financial Inbox` folder with the Service Account email (`client_email`) as **Viewer** (read-only).
4. Add `GOOGLE_DRIVE_FOLDER_NAME`, `GOOGLE_DRIVE_FOLDER_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, and `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` to `.env.local` and Vercel Environment Variables.

---

## 3. Deploy Free to Vercel (Hobby Plan)

1. Push the project folder to a **Private** GitHub repository.
2. Import the repository at [vercel.com/new](https://vercel.com/new).
3. Add all environment variables from `.env.local` under **Project Settings → Environment Variables**.
4. Click **Deploy**. `vercel.json` automatically configures the daily 08:00 WIB (`0 1 * * *` UTC) cron job for `/api/drive-sync/cron`.

---

## 4. Build Windows Desktop App (`.exe`) & Android App (`.apk`)

### Option A: Zero-Install Cloud Build via GitHub Actions (Recommended)
1. In your GitHub repo, open **Settings → Secrets and variables → Actions** and add:
   - `KASVYN_APP_URL` = your live Vercel URL (e.g. `https://your-kasvyn.vercel.app`)
   - *(Optional, recommended for signed release APK)* `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` — see instructions below.
2. Open **Actions → Build Kasvyn Apps (Windows .exe & Android .apk) → Run workflow**.
3. Download **`kasvyn-windows-exe`** (`Kasvyn-Setup.exe` & `Kasvyn-Portable.exe`) and **`kasvyn-android-apk`** (`Kasvyn-Android.apk`) directly from the workflow artifacts.

#### Generating Android Release Keystore Secrets (Signed Release APK)
Using a release keystore signs `Kasvyn-Android.apk` with Android APK Signature Scheme v2/v3 so future versions can update in place without uninstalling.

1. **Generate a keystore outside the Git repository** (requires JDK 17/21 `keytool`):
   - **Windows (PowerShell):**
     ```powershell
     & "C:\Program Files\Java\jdk-21\bin\keytool.exe" -genkeypair -v -keystore "$HOME\kasvyn-release.jks" -keyalg RSA -keysize 2048 -validity 10000 -alias kasvyn
     ```
   - **macOS / Linux:**
     ```bash
     keytool -genkeypair -v -keystore "$HOME/kasvyn-release.jks" -keyalg RSA -keysize 2048 -validity 10000 -alias kasvyn
     ```
   Enter a strong keystore password, fill in the certificate prompts, type `yes`, and press **Enter** to reuse the same password for the key.

2. **Encode the keystore to Base64** (copying directly to clipboard):
   - **Windows (PowerShell):**
     ```powershell
     [Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\kasvyn-release.jks")) | Set-Clipboard
     ```
   - **macOS:**
     ```bash
     base64 -i "$HOME/kasvyn-release.jks" | tr -d '\n' | pbcopy
     ```
   - **Linux:**
     ```bash
     base64 -w 0 "$HOME/kasvyn-release.jks"
     ```

3. **Add the 4 secrets in GitHub** (**Settings → Secrets and variables → Actions → New repository secret**):
   - `ANDROID_KEYSTORE_BASE64` = the Base64 string from step 2
   - `ANDROID_KEYSTORE_PASSWORD` = your keystore password from step 1
   - `ANDROID_KEY_ALIAS` = `kasvyn`
   - `ANDROID_KEY_PASSWORD` = your key password (same as `ANDROID_KEYSTORE_PASSWORD` if you pressed Enter)

> **Keep a private backup** of `kasvyn-release.jks` and its password in a password manager — **never commit `.jks` or `.keystore` files to Git**.

### Option B: Build Windows `.exe` Locally
```bash
npm --prefix desktop install
# Set KASVYN_APP_URL=https://your-kasvyn.vercel.app in .env.local
npm run desktop:build
```
Outputs appear in `dist-desktop/`.

### Option C: Build Android `.apk` Locally (requires JDK 21 & Android SDK)
```bash
npm --prefix mobile install
# Set KASVYN_APP_URL=https://your-kasvyn.vercel.app in .env.local
npm run android:build
```
Output appears at `Kasvyn-Android.apk`.

---

## 5. Updating & Releasing New Versions

Because Vercel is connected to your GitHub repository and both desktop (`.exe`) and mobile (`.apk`) apps load your live HTTPS Vercel deployment, updates are fast and safe (existing Supabase data is preserved).

### A. Everyday Web & Feature Updates (Auto-Deployed to Web, `.exe`, and `.apk`)
1. Make your changes locally and verify them:
   ```bash
   npm run test
   npm run typecheck
   npm run build
   ```
2. Commit and push to `main`:
   ```bash
   git add .
   git commit -m "feat: describe your update"
   git push origin main
   ```
3. **Vercel automatically builds and deploys** the new version within 1–2 minutes.
4. Because `.exe` and `.apk` run against your live Vercel URL, UI and API updates appear automatically on desktop and mobile the next time you open or refresh the app — **no reinstall required**.

### B. If an Update Adds New Environment Variables or Database Tables
- **New Environment Variables:** Add them in **Vercel → Project Settings → Environment Variables**, then trigger a redeploy (or push a new commit).
- **Database Schema Changes:** Run `npm run db:init` locally against your Supabase `DATABASE_URL` (or run the idempotent migration SQL in **Supabase → SQL Editor**). Existing financial records are not erased.

### C. Versioning & Rebuilding Native Wrappers (`.exe` & `.apk`)
You only need to rebuild `.exe` and `.apk` when you change `desktop/`, `mobile/`, app icons, or `KASVYN_APP_URL` — or when cutting a new versioned release:
1. Bump `"version"` (e.g., `1.0.0` → `1.1.0`) in `package.json`, `desktop/package.json`, and `mobile/package.json`.
2. Commit, push `main`, and push a matching Git tag:
   ```bash
   git add package.json desktop/package.json mobile/package.json
   git commit -m "chore: release v1.1.0"
   git push origin main
   git tag v1.1.0
   git push origin v1.1.0
   ```
3. Pushing a `v*` tag automatically triggers the **Build Kasvyn Apps** GitHub Actions workflow to produce updated `Kasvyn-Setup-1.1.0.exe`, `Kasvyn-Portable-1.1.0.exe`, and `Kasvyn-Android.apk` artifacts.

### D. Automatic Update Pop-Up for Forked Deployments
Kasvyn automatically checks public releases on [`m-tsaqif/kasvyn-personal-financial-tracking`](https://github.com/m-tsaqif/kasvyn-personal-financial-tracking/releases) (cached for 24 hours via `/api/updates`).
- **For maintainers:** Publish a **GitHub Release** (e.g., tag `v1.1.0` matching the updated `"version"` in `package.json`) with release notes. Every forked Vercel deployment running an older version will automatically display an in-app update pop-up with release notes and a **Skip this version** option.
- **For fork owners:** When notified of a new version (or via **Settings → App version & updates → Check for updates**), open your fork on GitHub and click **Sync fork → Update branch**; Vercel will automatically redeploy the new release.

### E. Instant Rollback (If Anything Breaks)
In **Vercel → Deployments**, open the `...` menu on any previous working deployment and click **Instant Rollback** to restore the previous production version in seconds.

---

## License

This project is licensed under the **MIT License** — see the [LICENSE](./LICENSE) file for details.
