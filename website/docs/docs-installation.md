/docs/installation/
Installation
Install the scoped CodeAtlas CLI with npm, pnpm or Yarn. The CLI works locally without an API key.

## Requirements

Use Node.js 24 or later. Run one of these commands in the application you want to explore. The unscoped npm package named `codeatlas` belongs to another project.

```sh
npm install -D @internet-kid/codeatlas
# or
pnpm add -D @internet-kid/codeatlas
# or
yarn add -D @internet-kid/codeatlas
```

## Verify the install

```sh
npx codeatlas --version
npx codeatlas "where is user input validated"
```

Use `pnpm exec codeatlas` or `yarn codeatlas` for the same commands in those package managers. The first query creates a private index. Add `.codeatlas/` to your project's `.gitignore`.

## Upgrade or remove

Run `npm install -D @internet-kid/codeatlas@latest` to upgrade. To uninstall, run `npx codeatlas setup --remove` before `npm uninstall @internet-kid/codeatlas`. Stop any local worker before removing generated cache files. [Read about cache contents](/docs/configuration/).

## Copy an install command
