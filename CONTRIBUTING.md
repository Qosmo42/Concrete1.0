# Contributing

Start from main. Follow the source build in README.md. Make focused changes in build/nemo, stage them there and generate the patch with `git -C build/nemo diff --cached HEAD > packaging/nemo.patch`. Review the diff and update the expected tree in scripts/source.sh using `git -C build/nemo write-tree`. Include regression tests and explain which desktop and storage cases you checked. Keep unrelated file operations unchanged. Do not submit packages, account details or private paths.
