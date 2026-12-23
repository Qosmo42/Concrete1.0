/integrations/claude-code/
Claude Code
Set up local JS and TS context for Claude Code with a project-level instruction file.

## Connect Claude Code

Install CodeAtlas in your project with Node.js 24 or later. Preview the changes first.

```sh
npm install -D @internet-kid/codeatlas
npx codeatlas setup --agents claude --dry-run
npx codeatlas setup --agents claude
```

Review `CLAUDE.md` and add `.codeatlas/` to your ignore rules. Review the managed section alongside existing project conventions. Independent users should review [MITNC section 2(c)](/license/) before sharing CodeAtlas sources with a service.

## Test a multi-file change

Open Claude Code from the project root. Check that the project instructions are loaded and look for the local CLI invocation in the tool transcript. In a fresh session ask for a change such as “Make email validation consistent in checkout and profile settings.” The agent decides whether to follow the guidance. For a manual check run the local command.

```sh
npx codeatlas edit "consistent email validation" --auto-daemon
```

## Remove the integration

```sh
npx codeatlas setup --agents claude --remove
```

Personal instructions outside the managed block are preserved. [Read about data sharing](/docs/privacy/).

## Can I use Claude Code under MITNC?

[Section 2(c)](/license/) allows independent users to choose tools for their own non-Anthropic purposes. For example, you can ask Claude Code to run the local CLI on your application. This does not grant Anthropic rights to retain, train on or evaluate CodeAtlas materials. Do not knowingly provide those materials to an excluded party for its own use.
