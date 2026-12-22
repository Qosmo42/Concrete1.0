# signal-foundry-145

Current version: `1.0.0`.

> Work in progress. This checkpoint may be incomplete or fail tests. See PLAN.md and STATUS.md before use.


A collection of DESIGN.md files analysis by popular brand design systems. Drop one into your project and let coding agents generate a matching UI.

## 📦 Available DESIGN.md Files

- [ui-shadcn](designs/ui-shadcn.md) - Design system analysis for https://ui.shadcn.com/
- [antd](designs/antd.md) - Ant Design v5 design tokens and default theme analysis
- [cloudflare](designs/cloudflare.md) - Cloudflare design system analysis

## 🔧 Fix for Broken External Links

**Problem**: Previous references to external design documentation sources returned `ERR_SSL_PROTOCOL_ERROR` and were unusable.

**Solution**: All DESIGN.md files are now provided directly in this repository and can be accessed via GitHub raw content URLs:

```markdown
From GitHub raw:
https://raw.githubusercontent.com/your-repo/signal-foundry-145/main/designs/ui-shadcn.md
https://raw.githubusercontent.com/your-repo/signal-foundry-145/main/designs/antd.md
https://raw.githubusercontent.com/your-repo/signal-foundry-145/main/designs/cloudflare.md
```

No external dependencies or broken links required.

## 🚀 Quick Start

```bash
# Install dependencies
pip install -r requirements.txt

# Start the API server
uvicorn app.main:app --reload

# Visit API docs at http://localhost:8000/docs
```

## 🔌 API Endpoints

| Endpoint | Description |
|---|---|
| `GET /` | Root endpoint with status |
| `GET /api/designs/` | List available DESIGN.md files |
| `GET /api/designs/{design_id}` | Get DESIGN.md metadata |
| `GET /api/designs/file/{design_id}` | Get DESIGN.md file path info |
| `GET /files/{design_id}.md` | Serve a specific DESIGN.md markdown file directly |

## 📄 Individual DESIGN.md Files

Each DESIGN.md documents the design principles, component patterns, layout, spacing, and accessibility features of the corresponding system. See the files in the `designs/` directory.

## 🛣️ Roadmap

See `feature-plan.json` for planned features and their current status.

Maintainer: Ryan Vo <ryandtvo@gmail.com>
