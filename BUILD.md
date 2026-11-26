# TornaWind: building and releasing

The app (`index.html` + `lib/`) runs inside Electron (`main.js`). electron-builder packages it into an NSIS installer. Updates are delivered through **GitHub Releases** at <https://github.com/hassantahir275/TornaWind>.

## One-time setup on a new PC
```powershell
npm install
node node_modules/electron/install.js
.tools\gh\bin\gh.exe auth login
```
The portable Git and GitHub CLI live in `.tools\` (not committed). If they are missing, install Git and GitHub CLI normally instead.

## Releasing a new version (this is what users get as an update)
1. Make your changes (usually in `index.html`) and check them with `npm start`.
2. Run, with a higher version number each time:
   ```powershell
   npm run release -- -Version 1.0.1 -Notes "Fixed parapet C&C pressures"
   ```
   This sets the version in `package.json`, builds the installer, commits and pushes the source, tags `v1.0.1`, and publishes a GitHub Release containing `TornaWind-Setup-1.0.1.exe`, its `.blockmap` and `latest.yml`.
3. That's all. Each installed TornaWind checks GitHub a few seconds after it starts. When a newer version exists it shows **"TornaWind 1.0.1 is available"** with an **Update now** button. After the download it offers **Restart and update**: the app closes, installs silently and reopens in about 30 s. Users can also use **Help → Check for Updates…** at any time.

The `-Notes` text appears in the update dialog under "What's new".

## Other commands
| Task | Command |
|---|---|
| Run the app without installing | `npm start` |
| Build an installer without publishing | `npm run dist`, which writes `dist/TornaWind-Setup-<version>.exe` |
| Regenerate `build/icon.ico` from the logo | `npm run icon` |

## How updating works
- `package.json` → `build.publish` points electron-updater at `hassantahir275/TornaWind`. The repo and its releases must stay **public**, or installed copies can't download updates.
- Only changed blocks are downloaded when possible (using `.blockmap` files), with a full download as the fallback.
- `build/installer.nsh` reopens TornaWind after an in-app update.
- Never delete an old release's assets: the `.blockmap` of the user's current version is used for smaller downloads.
- Updater activity is logged to `%APPDATA%\TornaWind\updater.log` on each user's PC.
- Testing: setting the `TORNAWIND_UPDATE_URL=http://127.0.0.1:<port>/` environment variable makes an installed copy read updates from a local folder instead of GitHub (localhost only).

## Notes
- The scripts call `node node_modules/...` directly because the `&` in this folder's name breaks npm's `.cmd` shims.
- The installer isn't code-signed. Windows SmartScreen shows "Windows protected your PC" on first install until it's signed with a code-signing certificate (set `CSC_LINK` / `CSC_KEY_PASSWORD` when building). In-app updates don't trigger SmartScreen.
