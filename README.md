# EverNear — standalone Cloudflare edition

Independent photo/video management and remote display playback for family frames and business signage. You own the hosting, repository, authentication records, database and storage. The application does not use any third-party sign-in or external hosting dependency.

## Deploy to your Cloudflare account

Use **DEPLOY.md** for the step-by-step GitHub + Cloudflare Pages setup. No server, port forwarding, or dedicated computer is required on the management side. Cloudflare Pages serves the web portal and an advanced-mode Worker handles the API. D1 stores account/device/playlist records; private R2 stores media. The native Windows application on the Surface polls the API every 20 seconds and caches media locally.

## Files
- `worker/`: portal frontend and backend API.
- `migrations/`: database schemas; `schema.sql` combines both for initial setup.
- `player/`: C# WPF player source, install/uninstall scripts, and its instructions.
- `scripts/build.mjs`: dependency-free Pages build and Windows ZIP generation.
- `tests/`: local lifecycle and security regression test suite.
- `wrangler.example.toml`: optional CLI configuration template (not needed for GitHub deployment).
- `package.json`: Node project build and test commands.

## Build and test locally

Node.js 22 or later is required. No npm packages are needed for the source build.

```sh
npm test
npm run build
```

The build creates `dist/_worker.js`, `dist/index.html`, and the standalone Windows player ZIP. Pages routes the advanced-mode Worker over the deployed site.

## Current trial capabilities and boundaries

- Email + password sign-in, individual accounts, private admin dashboard, optional invite code, secure session cookie, and one-time account recovery codes. Save the code at registration; the email label is not a verified mailbox and email-based reset/MFA are not configured.
- Administrator setup uses an independently configured secret at registration. Only one administrator can register; admin cannot see customer media through the dashboard, but can manage account access and usage.
- Passwords are salted PBKDF2-SHA256 (100,000 iterations, the Workers per-call limit), pre-hashed with a strong deployment-specific HMAC pepper stored as a Cloudflare secret. This is an invite-only trial design recommendation, not an external security certification or a production audit. Before a public commercial rollout, add verified email, MFA, abuse controls, monitoring, privacy/retention policy, and a reviewed production password KDF/identity provider; OWASP's general PBKDF2-SHA256 recommendation is higher than the Workers per-call ceiling.
- Current limits: 10 displays per account, 100 media files, 512 MiB total storage per account, 40 MiB per file, 99 playlist items. Billing, subscription tiers, and scheduled playlists are not implemented in this release.
- Device tokens are random, scoped to one display, hashed server-side and protected with Windows DPAPI locally. Players can display last cached content while offline; a remote delete/revocation cannot take effect on a disconnected device until it reconnects.
- MP4 (H.264/AAC) recommended; native Windows playback depends on codecs. GIF is displayed as a still frame. Installer builds the native executable with the installed .NET Framework compiler and is unsigned. Physical Surface test and real Cloudflare runtime test are still pending.
- Local regression tests use SQLite and an in-memory R2 substitute, not a live Cloudflare account. They verify customer isolation, sign-in/recovery, admin authorization and device/media lifecycle; they are not a comprehensive penetration test.
- No commercial or paid Cloudflare subscription has been initiated by the build. Storage and compute usage count against the account's Cloudflare allowances; verify pricing and quotas before enabling public registrations.

## EverNear 1.1 design release

The public homepage uses original generated family photography stored as a local project asset, a family-first visual identity and a separate business section. The portal includes private sign-in/registration, a redesigned display dashboard, media search and photo/video filtering, and the renamed Windows player. The marketing photo is illustration only and is never placed in customer libraries. There are no externally hosted fonts, scripts or images.

The working brand is EverNear; verify naming/domain availability before a public commercial launch. The local tests exercise API behavior and generated HTML/assets, not a real Cloudflare deployment or physical Windows playback.
