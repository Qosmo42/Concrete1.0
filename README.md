# AegisVM

Lua and Luau virtual machine obfuscator Discord bot built with TypeScript and discord.js.

## Features

- Full obfuscation pipeline: Lexer, Parser, AST, Obfuscator, Compiler, and VM generator
- Stack-based VM (1-3 nested layers) and Register-based VM
- Identifier renaming, XOR string encoding, and control flow scrambling
- Anti-tamper, anti-debug, opaque predicates, and polymorphic opcode remapping
- Interactive Discord protection panel accepting `.lua` and `.txt` files
- Tier-based membership system with automated expiration notifications

## Project Structure

```text
src/
  ast/            AST node types
  lexer/          Luau tokenizer
  obfuscator/     Identifier renaming, string encoder, control flow scrambler, printer
  parser/         Recursive-descent Luau and type parser
  security/       Anti-tamper, anti-debug, opaque predicates, polymorphic & rolling encryption
  vm/             Stack VM, Register VM, compilers, LZMA helper
  tokens.ts       Token definitions
bot/
  commands/       Slash commands (/protect, /membership, /manage-membership, /status, /help)
  core/           Bridge between bot options and obfuscator engine
  handlers/       Command, interaction, and error handlers
  membership/     Tier permissions, JSON repository, scheduler, DM notifier
  test/           Membership system test suite
  utils/          Embed builders, icons, and logger
```

## Requirements

- Node.js 18+
- npm 9+
- A Discord bot application

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a `.env` file in the root directory and fill in your values:

   ```env
   BOT_TOKEN=
   CLIENT_ID=
   ADMIN_IDS=
   ```

   - `BOT_TOKEN`: Discord bot token from the Developer Portal
   - `CLIENT_ID`: Discord application ID
   - `ADMIN_IDS`: Comma-separated Discord user IDs with founder (`CEO`) permissions

3. Build the project:

   ```bash
   npm run build
   ```

## Usage

```bash
npm run bot
```

On Windows, you can also use `start.bat` (runs in the background) and `stop.bat`.

### Commands

| Command | Access | Description |
| :--- | :--- | :--- |
| `/protect [file]` | Everyone | Upload a `.lua` or `.txt` script and configure protection options |
| `/membership` | Everyone | View your active plan, expiration date, and unlocked features |
| `/manage-membership` | Admin / CEO | Grant, update, extend, cancel, or list user memberships |
| `/status` | Everyone | Display bot latency, uptime, memory usage, and operation stats |
| `/help` | Everyone | Show command overview and tier summary |

### Membership Tiers

| Feature | FREE | BASIC | PRO | PREMIUM / ADMIN |
| :--- | :---: | :---: | :---: | :---: |
| AST Obfuscation & Renaming | Yes | Yes | Yes | Yes |
| Polymorphic Seed & Watermark | Yes | Yes | Yes | Yes |
| String Encryption | - | Yes | Yes | Yes |
| Control Flow Obfuscation | - | Yes | Yes | Yes |
| Stack VM | - | - | Yes (up to 2x) | Yes (up to 3x) |
| Register VM | - | - | - | Yes |
| Anti-Tamper / Anti-Debug / Opaque Predicates | - | - | Yes | Yes |

### Tests

```bash
npm run build
npm test
```

## License

[MIT](./LICENSE)
