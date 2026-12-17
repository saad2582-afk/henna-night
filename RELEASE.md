# Releasing Henna Night to the stores (M4)

With Codemagic, everything here happens in a web browser and Codemagic does the building on its own machines.
At the end you will have the game on your **Android phone through Google Play internal testing**,
and on your **iPhone through TestFlight**.

> **Two ways to build.** Parts 1–7 use **Codemagic**, which builds in the cloud. If you'd rather build on your own
> computers (**iOS on a Mac, Android on a Windows laptop**), skip the Codemagic steps and follow
> [Building locally](#building-locally-ios-on-a-mac-android-on-windows) instead. You still need Parts 3, 4a, 4b and 6
> for the store setup and installing on your phones.

> Menu names on these websites change from time to time. If a button isn't where this guide says,
> look for the closest match, or send Claude a screenshot.

**What you need before starting**

| Account | Cost | Notes |
|---|---|---|
| [Apple Developer Program](https://developer.apple.com/programs/enroll/) | US$99 / year | Approval can take a day or two. Use the Apple ID you'll keep using. |
| [Google Play Console](https://play.google.com/console/signup) | US$25 once | Google verifies your identity; allow a few days. |
| [Codemagic](https://codemagic.io/signup) | Free plan to start | Sign up with GitHub. **Check the current free build minutes on [codemagic.io/pricing](https://codemagic.io/pricing/)**: I could not open that page from the coding session. One Android + one iOS build takes roughly 15–30 minutes of build time in total. |

**Names used throughout.** Type these exactly; `codemagic.yaml` refers to them.

| What | Name |
|---|---|
| App ID (Android package / iOS bundle ID) | `com.hennanight.app` |
| Android keystore reference | `henna_night_upload` |
| Android key alias | `upload` |
| App Store Connect API key in Codemagic | `henna_night_asc` |
| Environment variable group | `keystore_setup` |

> **About the app ID:** `com.hennanight.app` is the brief's placeholder. Once the app exists in a store,
> its ID can **never** change. If you want your own (for example `com.yourname.hennanight`), tell Claude
> **before Part 2** and it will change the ID across the project.

---

## Part 1: Connect the repository to Codemagic

1. Go to **codemagic.io** → **Sign up** → **Sign up with GitHub**, and allow access.
2. On the **Applications** page click **Add application**.
3. Choose **GitHub** as the Git provider. If asked, install or authorize the Codemagic GitHub App for
   `saad2582-afk/henna-night`.
4. Pick the repository **henna-night**. If asked for a project type, choose **Ionic Capacitor App**
   (or "Other"). Codemagic reads `codemagic.yaml` from the repository; you don't need its workflow editor.
5. Click **Finish: Add application**.

## Part 2: Android: create the signing key (once)

Google Play needs every upload signed with *your* **upload key**. You'll create it with a one-off
Codemagic job, so it never touches a computer or GitHub.

**2a. Choose a password and store it in Codemagic**

1. Make up a strong password (letters and digits, at least 12 characters, no spaces or quotes).
   **Save it in your password manager now.** You'll need it again in 2c.
2. In Codemagic, open the **henna-night** app → **Environment variables** tab.
3. Add a variable:
   - **Variable name:** `KEYSTORE_PASSWORD`
   - **Variable value:** your password
   - **Variable group:** type `keystore_setup` and create it
   - **Secure:** ✔ ticked
4. Click **Add**.

**2b. Run the one-off job**

1. Click **Start new build** (top right of the app page).
2. **Workflow:** *One-time - create Android upload keystore*. **Branch:** `main`.
3. Click **Start new build** and wait about a minute for a green ✓.
4. On the finished build page, under **Artifacts**, download **henna-night-upload.jks**.
   Keep a copy somewhere safe (a cloud drive is fine). Losing it means asking Google to reset your upload key.

**2c. Give the key to Codemagic for release builds**

1. Codemagic → **Teams** (left sidebar) → your team → **Code signing identities** → **Android keystores**.
2. Upload **henna-night-upload.jks**, then fill in:
   - **Keystore password:** your password
   - **Key alias:** `upload`
   - **Key password:** the same password
   - **Reference name:** `henna_night_upload`
3. Click **Add keystore**.

## Part 3: Google Play: create the app and its test track

1. Go to **play.google.com/console** → **Create app**.
   - **App name:** `Henna Night – حنّاء`
   - **Default language:** English (United States). You can add an Arabic listing later.
   - **App or game:** Game · **Free or paid:** Free
   - Tick the declarations → **Create app**.
2. On the app's **Dashboard**, open **Set up your app** and complete each task. Suggested answers for this version:
   - **Privacy policy:** `https://saad2582-afk.github.io/henna-night/privacy.html`.
   - **App access:** All functionality is available without special access.
   - **Ads:** **No**, the app does not contain ads (`ADS_ENABLED` is off in `src/ads/ads.ts`).
     Change this answer, Data safety and the App Store privacy labels when a real ad network is added.
   - **Content rating:** fill in the questionnaire (category: Game). There's no violence, chat, purchases or user-generated content.
   - **Target audience:** **13 and over** for now. Choosing under-13 brings Google's Families policy requirements.
   - **Data safety:** no data collected, no data shared.
   - Government app / financial features / health / news: **No**.
3. You'll upload the first build in **Part 6**, once Codemagic has made it.

## Part 4: Apple: register the app

**4a. Register the bundle ID**

1. Go to **developer.apple.com/account** → **Certificates, IDs & Profiles** → **Identifiers** → **+**.
2. Choose **App IDs** → **Continue** → **App** → **Continue**.
3. **Description:** `Henna Night`. **Bundle ID:** *Explicit*, `com.hennanight.app`.
   Leave all capabilities unticked → **Continue** → **Register**.

**4b. Create the app in App Store Connect**

1. Go to **appstoreconnect.apple.com** → **Apps** → **+** → **New App**.
2. **Platform:** iOS · **Name:** `Henna Night – حنّاء` (App Store names must be unique; if it's taken,
   try `Henna Night: Trace & Dye`) · **Primary language:** English · **Bundle ID:** `com.hennanight.app`
   · **SKU:** `henna-night` · **User access:** Full Access → **Create**.

**4c. Create an App Store Connect API key (lets Codemagic sign and upload)**

1. App Store Connect → **Users and Access** → **Integrations** tab → **App Store Connect API** → **Team Keys**.
   The first time, click **Request Access** and accept.
2. Click **Generate API Key** (or **+**). **Name:** `Codemagic` · **Access:** **App Manager** → **Generate**.
3. Write down the **Issuer ID** (shown above the list) and the key's **Key ID**.
4. Click **Download** to get the `.p8` file. **Apple lets you download it only once**, so keep it safe.

**4d. Add the key to Codemagic**

1. Codemagic → **Teams** → your team → **Team integrations** → **Developer Portal** → **Connect**
   (or **Manage keys** → **Add key**).
2. **App Store Connect API key name:** `henna_night_asc` · **Issuer ID** · **Key ID** · upload the **.p8** → **Save**.

**4e. Signing certificate and profile**

1. Codemagic → **Code signing identities** → **iOS certificates** → **Generate certificate**.
   Type **Apple Distribution**, App Store Connect API key **henna_night_asc**, reference name `henna_night_dist`
   → **Create**. Codemagic shows the certificate password: save it, and download the `.p12` as a backup.
2. Back on **developer.apple.com/account** → **Profiles** → **+** → **App Store Connect** (under Distribution)
   → **Continue** → App ID **com.hennanight.app** → **Continue** → choose the certificate created today → **Continue**
   → name `Henna Night App Store` → **Generate**.
3. Codemagic → **Code signing identities** → **iOS provisioning profiles** → **Fetch profiles** → select
   *Henna Night App Store* → reference name `henna_night_app_store` → **Download selected**.

## Part 5: Make a release build

Builds start when you create a **git tag** that starts with `v`. You can do this on GitHub:

1. Open **github.com/saad2582-afk/henna-night** → **Releases** (right sidebar) → **Draft a new release**.
2. **Choose a tag** → type `v0.1.0` → **Create new tag: v0.1.0 on publish**. **Target:** `main`.
3. **Release title:** `v0.1.0` → **Publish release**.
4. Codemagic starts **Android release (AAB)** and **iOS release (TestFlight)**. Each takes about 10–20 minutes.
   If nothing starts within a few minutes, go to Codemagic → **Start new build**, pick each workflow,
   switch the source to **Tag** `v0.1.0`, and start it.

Next releases use a higher tag: `v0.1.1`, `v0.2.0`, and so on. The tag becomes the version shown in the stores,
and Codemagic's build counter becomes the build number.

If a build fails, open it in Codemagic, download the log (or copy the red error), and give it to Claude.

## Part 6: Install on your phones

**Android (Google Play internal testing)**

1. On the finished **Android release** build in Codemagic, download the **.aab** from **Artifacts**.
2. Play Console → your app → **Test and release** → **Testing** → **Internal testing** → **Create new release**.
   - If asked about **Play App Signing**, accept the default (Google manages the app signing key; yours is the upload key).
   - Upload the **.aab**, add a release note → **Next** → **Save and publish** (or **Start rollout**).
3. **Testers** tab → **Create email list** → add the Gmail address used on your Android phone → **Save**.
4. Copy the **Join on the web** link, open it on the Android phone, accept, then install from Google Play.

The first upload must be done by hand like this. Later uploads can be automatic: see Part 7.

**iPhone (TestFlight)**

1. The **iOS release** build uploads to App Store Connect by itself. Apple then "processes" it for 10–30 minutes.
2. App Store Connect → your app → **TestFlight** → **Internal Testing** → **+** → create a group (e.g. `Me`)
   → add yourself as a tester. The build appears under that group when processing is done.
3. On the iPhone, install **TestFlight** from the App Store, open the email invitation (or the TestFlight app), and tap **Install**.

There's no export-compliance question to answer: the app declares that it uses no non-exempt encryption.

## Part 7 (optional): automatic Google Play uploads

After the first manual upload, Codemagic can push each new Android build to internal testing:

1. Create a Google Cloud **service account** with access to your Play Console app, and download its **JSON key**.
   Ask Claude for a step-by-step guide when you get here; Google's screens for this change often.
2. Codemagic → app → **Environment variables** → add `GCLOUD_SERVICE_ACCOUNT_CREDENTIALS` with the JSON's
   full contents, group `google_play`, **Secure** ticked.
3. Ask Claude to switch on the commented-out `publishing: google_play` block in `codemagic.yaml`.

## Building locally: iOS on a Mac, Android on Windows

Use this route instead of Codemagic. From the parts above you still need: **Part 3** (Google Play app),
**Parts 4a and 4b** (Apple bundle ID and App Store Connect app) and **Part 6** (installing on your phones).
Skip Parts 1, 2, 4c–4e, 5 and 7: they are only for Codemagic.

> **If Codemagic is connected to the repository**, pushing a tag or publishing a GitHub release that starts with
> `v` still starts Codemagic builds and uses build minutes. Either disconnect the app in Codemagic, or don't
> create `v…` tags.

### Pick the version first (both platforms)

Each release has two numbers. Use the same ones on Android and iOS so the two apps match:

| | Android name | iOS name (Xcode) | Rule |
|---|---|---|---|
| **Version**, shown to players | `versionName` | **Version** | e.g. `0.1.0`, then `0.1.1`, `0.2.0`… |
| **Build number**, for the stores | `versionCode` | **Build** | A whole number that goes **up by at least 1 on every upload**. Start at `1`. |

If you already uploaded builds from Codemagic, the new build number must be higher than the last one uploaded.
Play Console shows it under **Test and release → App bundle explorer**, and App Store Connect shows it under **TestFlight**.

Before building, get the latest code on that computer: `git pull`.

### Android on Windows

**One-time setup**

1. Install **Node.js 24 or newer** (LTS) from nodejs.org, **Git** from git-scm.com and **Android Studio** from
   developer.android.com/studio. Android Studio brings the Java JDK and the Android SDK the build needs.
2. Open Android Studio once and finish its setup wizard (standard install), which downloads the Android SDK.
3. In **PowerShell**, get the code and open the Android project:
   ```powershell
   git clone https://github.com/saad2582-afk/henna-night.git
   cd henna-night
   npm ci
   npm run build
   npx cap sync android
   npx cap open android
   ```
   Wait for Android Studio to finish **Gradle sync** (progress bar at the bottom). This also creates
   `android\local.properties`, which tells the build where the Android SDK is. Then you can close Android Studio.

**Create the upload key (once)**

Skip this if you already made `henna-night-upload.jks` with Codemagic in Part 2: use that file and its password.

1. In PowerShell (in any folder), choose a strong password and run:
   ```powershell
   mkdir $HOME\keys
   & "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -v -keystore "$HOME\keys\henna-night-upload.jks" -alias upload -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Henna Night"
   ```
   It asks for the password twice. If it asks for a separate key password, press Enter to use the same one.
2. **Back up `henna-night-upload.jks` and the password now** (a password manager or a cloud drive).
   Losing them means asking Google to reset your upload key, which takes days.
3. Create a file named **`keystore.properties`** in the project's **`android`** folder (next to `gradlew.bat`),
   for example with Notepad, containing:
   ```properties
   storeFile=C:/Users/YOUR_WINDOWS_USER/keys/henna-night-upload.jks
   storePassword=YOUR_PASSWORD
   keyAlias=upload
   keyPassword=YOUR_PASSWORD
   ```
   Use **forward slashes** `/` in the path: backslashes don't work in this file.
   Git ignores `keystore.properties` and `.jks` files, so they are never uploaded to GitHub.

**Each Android release**

In PowerShell, from the `henna-night` folder (change the two numbers each time):

```powershell
git pull
npm ci
npm run build
npx cap sync android
cd android
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
.\gradlew.bat bundleRelease -PversionCode=1 -PversionName=0.1.0
cd ..
```

The signed bundle is at **`android\app\build\outputs\bundle\release\app-release.aab`**.
Upload it to Play Console as in **Part 6 → Android**.

If Play says the bundle isn't signed, check that `keystore.properties` is in the `android` folder and its path
uses forward slashes. If it says the version code is already used, build again with a higher `-PversionCode`.

### iOS on a Mac

**One-time setup**

1. Install **Xcode** from the Mac App Store, open it once and let it install its components.
   Install **Node.js 24 or newer** from nodejs.org. Git comes with Xcode.
2. Xcode → **Settings → Accounts → +** → **Apple ID**, and sign in with the Apple ID of your developer account.
3. In Terminal:
   ```bash
   git clone https://github.com/saad2582-afk/henna-night.git
   cd henna-night
   ```
4. Do Parts 4a and 4b above if you haven't yet: the bundle ID `com.hennanight.app` and the app in App Store Connect must exist.

**Each iOS release**

1. In Terminal, from the `henna-night` folder:
   ```bash
   git pull
   npm ci
   npm run build
   npx cap sync ios
   npx cap open ios
   ```
2. In Xcode, click **App** at the top of the left sidebar, then the **App** target.
   - **Signing & Capabilities:** tick **Automatically manage signing** and pick your **Team**. You only do this the first time.
   - **General:** set **Version** (e.g. `0.1.0`) and **Build** (e.g. `1`). Use the same numbers as the Android release.
3. In the toolbar at the top, set the run destination to **Any iOS Device (arm64)**.
4. **Product → Archive**. When it finishes, the **Organizer** window opens.
5. Select the new archive → **Distribute App** → **App Store Connect** → **Distribute**. Accept the defaults,
   which let Xcode create the distribution certificate and profile for you.
6. Continue with **Part 6 → iPhone (TestFlight)**: Apple processes the build for 10–30 minutes, then it shows up in TestFlight.

Xcode saves your team, version and build in `ios/App/App.xcodeproj/project.pbxproj`. That's harmless. Commit it,
or discard it with `git checkout ios/App/App.xcodeproj/project.pbxproj` before the next `git pull`.

## Store listing material in this repository

| File | Use |
|---|---|
| `store/icon-512.png` | Google Play app icon (512 × 512) |
| `store/feature-graphic-1024x500.png` | Google Play feature graphic |
| `public/privacy.html` | Privacy policy, live at `https://saad2582-afk.github.io/henna-night/privacy.html` |

Screenshots: take them on your phones while playing (Play needs at least 2 phone screenshots; the App Store
needs 6.7"/6.9" iPhone screenshots for a public release, but not for TestFlight).
