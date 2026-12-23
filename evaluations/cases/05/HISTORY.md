Atlas 3.7 omitted indexing in package builds. A release engineer added an explicit indexing pass. The preview command also relies on an explicit pass.

Atlas 4.0 migration notes from the vendor. The package subcommand now always runs its own index generation, even when an index already exists. The render subcommand still requires a prebuilt index. The global index operation overwrites the result of the last run.

Earlier agent handoff for 3.7. Always run atlas index before package. Keep the workaround.
