# Road to the Cup
3D football game. Vite + Three.js, plain JavaScript (ES modules).

## Who owns what
- Claude Code (game logic): src/main.js, src/core/, src/game/, src/levels/, src/ai/,
  src/ui/, src/audio/, src/visual-stub/, tests/, package.json, vite.config.js, CREDITS.md
- Codex (3D visuals): src/visual/, src/visual-test/, visual-test.html, public/assets/,
  art-src/, tools/blender/, docs/ART_STYLE.md, docs/screenshots/, docs/CREDITS_ART.md
- Shared and FROZEN: src/contracts/visual-api.js (change only with owner approval)
- Shared, append-only: TODO.md (write only in your own section), CONTRACT_CHANGES.md

## Rules
- Never edit the other agent's files. Need something there? Write it in TODO.md.
- Never change the contract. Propose changes in CONTRACT_CHANGES.md.
- One branch per agent: claude/game and codex/visual. Small commits.
- Before every push: npm test && npm run build. No console errors or warnings.
- Every PR is reviewed by the other agent. The owner merges.
