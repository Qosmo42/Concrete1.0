# Download

Every Deciplain release is published on **GitHub Releases**, the only official download source. The table below is
generated from the latest release each time this site is built. This website hosts no files of its own.

<!-- RELEASE-DOWNLOADS -->

## Which file do I need?

| Your computer | File | Instructions |
|---|---|---|
| Windows 10 or 11 | `Deciplain-<version>-windows-x64-experimental-setup.exe` | [Install on Windows](install/windows.md) |
| Mac with Apple Silicon (M1 or later) | `Deciplain-<version>-macos-arm64-experimental.dmg` | [Install on macOS](install/macos.md) |
| Mac with an Intel processor | `Deciplain-<version>-macos-x86_64-experimental.dmg` | [Install on macOS](install/macos.md) |
| Linux on x86-64 | `deciplain-<version>.tar.gz` | [Install on Linux](install/linux.md) |

On a Mac, choose **Apple menu → About This Mac**: "Chip: Apple M…" means Apple Silicon, "Processor: Intel" means Intel.

!!! warning "Experimental builds"
    Files marked *experimental* have passed Deciplain's automated checks on GitHub's Windows and macOS machines but
    have not yet been verified on real desktops. On Windows, Deciplain opens in its own window, or in a browser window
    when Microsoft Edge WebView2 is unavailable, and coding agents are not available. On macOS they are an
    experiment, and no signed-in agent run has been tested yet. See
    [Platform support](reference/platform-support.md#known-limitations-in-010-rc4).

## Check the download

Each release includes `SHA256SUMS.txt`. Compare the checksum of the file you downloaded with the line for that file:

=== "Windows"

    ```bat
    certutil -hashfile Deciplain-<version>-windows-x64-experimental-setup.exe SHA256
    ```

=== "macOS"

    ```sh
    shasum -a 256 Deciplain-<version>-macos-arm64-experimental.dmg
    ```

=== "Linux"

    ```sh
    sha256sum -c --ignore-missing SHA256SUMS.txt
    ```

**The Windows installer is unsigned**, and the macOS app is not signed with an Apple Developer ID or notarized. Windows and macOS
therefore warn on first use. The install pages show how to proceed, and why the checksum matters.

You can also check where a file was built: every file has a build provenance attestation, and the release notes give
the command to verify it with the [GitHub CLI](https://cli.github.com/). It shows that GitHub Actions built the file
from this repository. It does not replace code signing.

## Building from source

The source code of every release is attached to it as well. [Contributing](project/contributing.md) explains how to
run Deciplain from a checkout.
