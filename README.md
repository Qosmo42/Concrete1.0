# KeePassHTTP (alan-null fork) Arch package

An Arch Linux/CachyOS package for the maintained
[alan-null KeePassHTTP fork](https://github.com/alan-null/keepasshttp).
The recipe installs the official upstream PLGX release into KeePass's
system plugin directory. The old KeePassHTTP package conflicts with this
package and is replaced in a single Pacman transaction.

## Build and install

```sh
git clone https://github.com/data219/keepass-plugin-http-alan-null.git
cd keepass-plugin-http-alan-null
makepkg -si
```

Save the KeePass database and exit KeePass before installation. Restart it
afterwards. Review the package transaction when Pacman asks about removal
of the previous package.

## Automated updates

The GitHub workflow checks for a stable upstream release daily and can also
be run manually. It uses the official GitHub release asset's SHA-256 digest
to update the recipe, regenerates .SRCINFO and builds the package in an Arch
Linux container before committing the change. A release with an unexpected
asset URL, missing digest, or changed digest for the same version fails
the workflow.

## AUR publication

Publication is prepared for the package name
`keepass-plugin-http-alan-null`. An AUR account with permission to publish
that package and an SSH key registered in the account are required. The
workflow keeps AUR publication disabled until configured.

After registering, use a dedicated SSH key and set the following GitHub
repository settings:

- Secret `AUR_SSH_PRIVATE_KEY` with the dedicated key.
- Variable `AUR_SSH_KNOWN_HOSTS` with the independently verified AUR SSH
  host-key entry.
- Variable `AUR_PUBLISH_ENABLED` set to `true`.

Run the update workflow manually once to publish the initial PKGBUILD and
.SRCINFO. Subsequent successful runs publish updates through the same
AUR Git repository. Once it appears in the AUR, install or update normally
with `yay -S keepass-plugin-http-alan-null` and `yay -Syu`.

Until AUR publication, update locally with `git pull --ff-only` followed by
`makepkg -si`. GitHub hosting alone does not add a package to AUR.
