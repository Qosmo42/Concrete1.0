# Future Bazzite Portal / ujust integration

This project intentionally does not modify a live Bazzite tree or publish a
remote repository. The installable artifact is compatible with Decky's
single-plugin archive structure. The source is ready to be placed in a Git
repository named `frosted-fluorite`.

Bazzite Buddy's repository is
[ublue-os/decky-bazzite-buddy](https://github.com/ublue-os/decky-bazzite-buddy).
It supports installing its downloadable ZIP in Decky's developer settings.

After device testing and maintainer review:

1. Decide the repository owner (individual or Bazzite/Universal Blue).
2. Push the source and create a versioned release tag. The GitHub Actions
   workflow will attach the installer and SHA-256 file to the release.
3. Implement an install/update recipe in Bazzite using the reviewed release
   URL and checksum, preferably Decky's supported install mechanism. Avoid
   remote shell scripts and avoid overwriting other plugins or settings.
4. Add a Portal card pointing at the reviewed recipe. Require Decky, offer
   install/update/remove, and communicate the actual experimental status.
5. Validate installation, update, removal and recovery on the testing branch.

Keep the ujust recipe and Portal tile out of this project until the remote
repository, release URL and installation policy are agreed. Do not reference
a nonexistent GitHub release.
