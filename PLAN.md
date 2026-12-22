# Product development plan

Each round completes one feature or repair. Future items are planned, not implemented claims.

## Current round

setup-basics

## Roadmap

### setup-basics — Project scaffolding and basic structure

Status: done

Acceptance:
- feature-plan.json exists with valid schema
- PLAN.md exists with project description
- FastAPI app runs without errors
- At least one DESIGN.md file is present

Implementation: `app/main.py`, `app/designs/`

Tests: `test_app.py`

### design-files — DESIGN.md files for popular brands

Status: done

Acceptance:
- ui-shadcn.md DESIGN.md file present and valid
- antd.md DESIGN.md file present and valid
- cloudflare.md DESIGN.md file present and valid

Implementation: `app/designs/ui-shadcn.md`, `app/designs/antd.md`, `app/designs/cloudflare.md`

### broken-links-fix — Fix broken getdesign.md links (issue #377)

Status: done

Acceptance:
- README.md updated with GitHub raw content URLs
- No references to https://getdesign.md/ remain
- Links resolve to GitHub content

Implementation: `README.md`

