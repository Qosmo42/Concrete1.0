# MONOPOLY UZ — Online Multiplayer Beta

## Deployment
This is a Node.js + Express + Socket.IO application intended for Render (or another Node.js host with WebSocket support).

- Build command: `npm install`
- Start command: `npm start`
- Health check: `/health`

The repository includes `render.yaml` for Blueprint deployment. GitHub stores the source; Render runs the live multiplayer server.

## Current features
- Online rooms for 2–4 players with a six-character room code
- Server-authoritative dice, turns, property purchases and rent
- Uzbekistan and classic Monopoly-style property boards
- Player-selected classic metal token pieces and player colors
- Animated banker assistant and animated dice presentation
- Property ownership color markers
- Centered property purchase deed modal
- Day/night appearance toggle and three color palettes
- Responsive board and player panels

## Next development
- Integrate the complete local demo rules and full Chance/Community Chest decks
- House/hotel building, auctions, trading, mortgages and complete jail rules
- Reconnection tokens and persistent rooms
- Automated multiplayer/rules tests and server-side anti-cheat hardening

Independent fan project; not affiliated with or endorsed by Hasbro. Monopoly and related game elements are trademarks of their respective owner. Use licensed or original assets for public commercial release.
