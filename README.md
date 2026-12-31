# RK Aim Lab — built from `AutoAimController.cs`

`AutoAimController.cs` (your Unity C# aim-assist script) ke base kore baniyeche ekta **playable, installable app**. Eta te script-er shob logic (`AcquireBestTarget`, `HasLineOfSight`, `DirectionTo`, `ApplySoftAssist`, `onTargetChanged`, `onFireDown`, `onFireUp`) exactly port kora hoyeche ekta live aim-trainer demo-e — ar demo-r settings diye ami customized C# script + real `.unitypackage` generate korte paro.

> **Ready APK:** `releases/RK-AimLab.apk` — ekta **signed, installable Android APK** (debug key-e signed, offline WebView shell, `com.rk.aimlab`). Phone-e copy kore tap kore install korte paro ("Install unknown apps" allow korle hobe). Chaile Chrome diye WebAPK hishabebao install korte paro, ba nijer key diye `android/` project theke nije build korte paro.

---

## 📱 Android-e install kora (APK / app icon)

### Option 0 — Direct APK
`releases/RK-AimLab.apk` file-ta phone-e pathao / download koro → tap kore install koro. APK-ta samputi **offline** chole; kono internet lagbe na.

### Option A — Taratari (Chrome WebAPK)
1. Ei app-ta Android Chrome-e khulo (live preview link ba GitHub Pages).
2. **⋮ → Install app** (ba *Add to Home screen*) tap koro.
3. Android ekta **WebAPK** install korbe — alada icon, fullscreen, offline chole.

### Option B — Real `.apk` file build kora
**GitHub Actions (kono software install lagbe na):**
1. Ei branch GitHub-e push koro.
2. Repo-r **Actions → Build Android APK → Run workflow** (ba push-e automatically chole).
3. Run shesh-e **Artifacts → `rk-aim-lab-apk`** theke `app-release.apk` download koro → phone-e install koro.

**Local machine (Android Studio / JDK 17 + Android SDK):**
```bash
cd android
./build-apk.sh          # or open android/ in Android Studio → Build APK(s)
# output: android/app/build/outputs/apk/release/app-release.apk
```
Android project-ta `aim-lab/` kothay web app-ta `assets/www/`-e bundle kore, tai APK-ta **samputi offline** chole — internet lagbe na.

---

## 🎮 App-e ki ki ache

- **Live tactical range**: moving targets, cover blocks, aim cone gizmo, line-of-sight ray, lock brackets, tracers, score / accuracy / kill counter.
- **Faithful port**: `AutoAimController.cs`-er shob serialized field, target scoring (`angle + dist * 0.15`), retarget interval, turn speed, soft-assist `Slerp`, auto-fire tolerance ebong live UnityEvent log.
- **Tune tab**: 12 serialized field-er slider + 5 preset (*Balanced, Competitive, Full Lock-On, Soft Assist, No Assist*). Settings localStorage-e save hoy.
- **Export tab**: current settings bake kore `AutoAimController.cs` + `AutoAimDemoSetup.cs` + `DemoWeapon.cs` + `README.md` diye **valid `.unitypackage`** download (browser-ei tairi hoy), ba shudhu `.cs` copy/download.
- **Controls**: pointer/drag diye aim · click / hold / `<kbd>Space</kbd>` / FIRE button diye shoot · `Tab` assist toggle · `L` lock-on · `F` auto-fire · `P` pause · `R` reset.

---

## 🎯 Unity-e install kora

1. **Export** tab theke `RK-AimLab.unitypackage` download koro (ba `aim-lab/assets/RK-AimLab.unitypackage` use koro).
2. Unity-te: **Assets → Import Package → Custom Package…** → file-ta select koro.
3. Menu: **RK Aim Lab → Create Demo Scene** — eta `RK Enemy` / `RK Obstacle` layer, player, cover, targets, camera ar wired `DemoWeapon` baniye dey. **Play** chapo.
4. Nijer game-e use korte: `AutoAimController` player/camera rig-e lagao → `enemyLayer` (enemy colliders) ar `obstacleLayer` (shudhu wall/cover) set koro → `onFireDown` / `onFireUp` nijer weapon-e wire koro. `lockOn = false` hole `ApplySoftAssist(rawLookDirection)` call koro.

Script-ta shudhu `UnityEngine` physics (nijer scene-er collider) use kore — kono memory read, process injection ba other-app automation kore na.

---

## 📁 File structure

| Path | Kaj |
| --- | --- |
| `aim-lab/` | Installable PWA (app shell, engine, Unity exporter, icons, service worker) |
| `aim-lab/assets/AutoAimController.cs` | Tomar original file (unchanged) |
| `aim-lab/assets/RK-AimLab.unitypackage` | Prebuilt Unity package (default values) |
| `aim-lab/tools/` | Icon generator, package builder, engine tests |
| `releases/RK-AimLab.apk` | Ready-to-install signed Android APK |
| `android/` | Native offline WebView Android project -> APK |
| `.github/workflows/build-apk.yml` | GitHub Actions APK builder |
| `index.html`, `dashboard.html`, `admin.html`, `firebase-config.js`, `google-services.json` | Original RK Panel files — unchanged |

Tests: `node aim-lab/tools/test-engine.mjs`
