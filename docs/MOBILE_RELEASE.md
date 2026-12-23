# Optional Android Release Pipeline (Future)

The desktop release workflow (`.github/workflows/release.yml`) targets Windows, macOS (Apple Silicon & Intel), and Linux without touching mobile tooling.

Once the desktop pipeline is stable, an optional Android `.apk` job can be added on `ubuntu-22.04`:

## Prerequisites
1. Java JDK 17 (`actions/setup-java@v4`)
2. Android SDK + NDK (`android-actions/setup-android@v3`)
3. Rust Android targets:
   ```bash
   rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
   ```
4. Initialize the Tauri Android project once locally:
   ```bash
   npx tauri android init
   ```

## Example GitHub Actions Job
```yaml
  build-android:
    runs-on: ubuntu-22.04
    if: github.event_name == 'workflow_dispatch'
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: "17"
      - uses: android-actions/setup-android@v3
      - uses: dtolnay/rust-toolchain@stable
        with:
          targets: aarch64-linux-android,armv7-linux-androideabi
      - run: npm ci
      - run: npx tauri android build --apk
```

Store Android keystore credentials in GitHub Secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) before distributing signed APKs.
