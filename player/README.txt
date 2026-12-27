EverNear Windows Player — trial build
=====================================
1. Extract the archive on a Windows 10/11 Surface or PC.
2. Double-click Install.cmd. It compiles the included C# WPF source locally using Windows .NET Framework 4.x, installs the native application under your user profile, and adds desktop/startup shortcuts. No administrator permissions or Edge are needed.
3. Create a display in the portal, choose Pair device, and enter the portal HTTPS address (for example, https://your-project.pages.dev) and the displayed 12-character code in the player.
4. Once paired, the full-screen player checks for changes every 20 seconds, downloads the active playlist, and replays locally. Esc closes the player. Reopen using the desktop shortcut.
5. For an unattended display, keep Windows awake/powered and signed in to the account that installed the app. The startup shortcut operates on sign-in, not before login.
6. Pairing tokens are protected using Windows DPAPI; cached media is in the current Windows user's LocalAppData under EverNearStandalone. While disconnected, old content remains available until the player reconnects. To revoke a player, delete the display or generate a new pairing code.
7. Recommended format: JPG/PNG and H.264/AAC MP4. MOV support depends on installed media codecs. GIF plays as a still frame. Videos may differ by Windows edition/codecs.
8. To remove the player and cache, close it and run Uninstall.cmd.
This trial is not code-signed and has not yet been verified on a physical Surface. Review the included source. The first real-device run should test pairing, playback, Wi-Fi loss, refresh and reboot.
Portal: Use the HTTPS URL of your own deployed Cloudflare Pages project.
