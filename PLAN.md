# Product development plan

Each round completes one feature or repair. Future items are planned, not implemented claims.

## Current round

atlas-react-frontend

## Roadmap

### atlas-core-skeleton — Atlas Engine Core Skeleton

Status: done

Acceptance:
- FastAPI server running on port 8000
- React frontend served at /
- Health check endpoint responding

Implementation: `atlas_engine/core.py`, `atlas_engine/__init__.py`

Tests: `tests/test_core.py`

### atlas-react-frontend — React Frontend Scaffold

Status: in_progress

Acceptance:
- JSX renders without errors
- Component mounts in DOM

Implementation: `frontend/src/App.jsx`, `frontend/package.json`, `frontend/vite.config.js`

Tests: `tests/frontend-test.js`

