# Cloudflare Pages + GitHub deployment

## 1. Upload the source to GitHub

1. Create a new **private** repository, e.g. `evernear`.
2. Extract the outer ZIP, then upload its **contents** (not the ZIP itself). `package.json`, `worker/`, `player/`, `scripts/`, `migrations/`, and the README should be at the repository root.
3. Commit to `main`. Do not put database IDs, passwords, tokens, or secret values in the repository.

## 2. Create Cloudflare resources

In your own Cloudflare dashboard (https://dash.cloudflare.com/), choose the existing account, not an unrelated deployment.

- Under Storage & databases → D1, create a database named **evernear-db**.
- Under R2 object storage, create a bucket named **evernear-media**. Do not enable public access or a public bucket URL. If enabling R2 requires billing enrollment, review the billing terms first.
- Initialize D1 using the complete `schema.sql` supplied at the repository root. In the D1 console, execute the SQL statements (individually if needed). The schema is idempotent; do not initialize an unrelated database.

An alternative to the D1 console, if you have Node.js installed, is to open a terminal in the extracted project folder and run the following, then select your own Cloudflare account in the login flow:

```powershell
npx wrangler@4 login
npx wrangler@4 d1 execute evernear-db --remote --file=schema.sql
```

The D1 database should contain users, sessions, auth_attempts, displays, media, and playlist tables.

## 3. Create the Pages project

In **Workers & Pages**, create a new **Pages** project connected to your GitHub repository. Select the private `evernear` repository and the main branch.

| Build setting | Value |
| --- | --- |
| Project name | evernear (or your chosen name) |
| Production branch | main |
| Framework preset | None |
| Build command | npm run build |
| Build output directory | dist |
| Root directory | repository root (blank) |
| Node version | 22 or later |

If the project starts an initial deployment before bindings are set, the login screen will report incomplete hosting setup. Configure the following before using the app.

## 4. Configure the Pages project's production bindings

In the Pages project, go to Settings → Bindings (or Settings → Functions → bindings, depending on dashboard layout). Add the following:

| Binding type | Variable name | Selected resource |
| --- | --- | --- |
| D1 database | DB | evernear-db |
| R2 bucket | BUCKET | evernear-media |

Then add these under Settings → Variables and Secrets. Mark all three as **secrets**; do not commit them to GitHub.

| Secret | Purpose |
| --- | --- |
| AUTH_PEPPER | Required. Generate a random value of at least 32 characters; store it in your password manager. Changing it later will invalidate existing password verification. |
| REGISTRATION_CODE | Recommended during trial. A separate random secret required for new customer registrations; share only with invited testers. Omit it to allow open registrations. |
| ADMIN_SETUP_CODE | Required if you want the administrator account. Use a different random secret, shared with nobody. Enter it under Administrator setup on your first registration. Remove it from the project after the administrator is created and redeploy. |

You can generate each 32-byte random value locally in Windows PowerShell using this command. Run it separately for each secret, and keep the results private:

```powershell
$b=New-Object byte[] 32
$r=[Security.Cryptography.RandomNumberGenerator]::Create()
$r.GetBytes($b)
$r.Dispose()
[BitConverter]::ToString($b).Replace('-','').ToLowerInvariant()
```

Set the compatibility date to 2026-12-27 or a current supported date. If prompted, use standard Workers compatibility settings; no Node compatibility flag is needed. Trigger a new production deployment after setting bindings/secrets. The URL Cloudflare provides (typically a `.pages.dev` address) is the portal URL. Do not use the previous test portal.

## 5. Test the Surface

1. Open your new Pages URL and choose Create an account.
2. Use an email address and a password of at least 15 characters. Enter your registration code if you enabled one. For your administrator account, also enter the separate administrator setup code.
3. Save the displayed recovery code somewhere private. It is the only recovery mechanism in this trial.
4. From Displays, select Add display, name it Surface Test, select Family frame or Business display, and upload a JPG/PNG photo and a compatible short MP4.
5. On the Surface, click **Download Windows player** in your portal, extract the ZIP, and run `Install.cmd`. This uses the Windows .NET Framework compiler to create/install a native `EverNearPlayer.exe` under your Windows user profile. No browser player or Edge is involved.
6. Choose Pair device beside the display. Enter the exact HTTPS portal URL and the one-time pairing code into the native player. The app downloads your playlist and displays it full-screen.
7. Add, reorder or remove files from a separate phone or computer. Allow about 20 seconds plus download time. Confirm offline playback by briefly disconnecting Wi-Fi and then reconnecting. Press Esc to exit.

The Windows installer adds a desktop shortcut and a per-user startup shortcut. A signed-in Windows session and power are required; the player requests that Windows stay awake while running full-screen. It is an unsigned trial and has not been exercised on a physical Surface yet.

## 6. Optional custom domain

Once the pages.dev URL is working, use the Pages project's Custom domains section to add a subdomain in your existing Cloudflare-managed domain. Set the domain you actually control. The Windows player can be re-paired to the new HTTPS origin afterward.

## Troubleshooting

- **Setup incomplete:** Check that D1 binding is exactly DB, R2 binding is BUCKET, AUTH_PEPPER is secret and at least 32 characters, and a new production deployment was made.
- **Server error on account creation:** Verify the schema and inspect Pages Functions logs. Test the password hashing path in the real Workers runtime. Do not weaken authentication or remove the secret to bypass an error.
- **No media:** Check the portal playlist and device status; files must be assigned to the selected display. Use H.264/AAC MP4 if a video does not play.
- **Player not pairing:** Use your exact deployed HTTPS origin, without a subdirectory; make a fresh 12-character code. Codes expire after 30 minutes and are one-time use.
- **Player compilation error:** Capture the message from Install.cmd. The trial uses Windows .NET Framework 4.x; confirm the Surface runs Windows 10/11, not another OS or restricted S mode.
- **Media exceeds trial limit:** Resize or re-encode your own media to fit the current 40 MiB per-file limit.
- **CLI deployments:** The optional wrangler.example.toml is for a manual Wrangler workflow. Copy it to wrangler.toml and insert the actual D1 database ID only if you intentionally choose that workflow; don't use placeholder bindings in GitHub builds.

Official Cloudflare docs:
- https://developers.cloudflare.com/pages/get-started/git-integration/
- https://developers.cloudflare.com/pages/functions/advanced-mode/
- https://developers.cloudflare.com/pages/functions/bindings/
- https://developers.cloudflare.com/d1/reference/migrations/
