from fastapi import FastAPI, HTTPException, Path
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
import os

app = FastAPI(title="signal-foundry-145", description="A collection of DESIGN.md files analysis by popular brand design systems")

# Serving static designs directory under /files prefix to avoid routing conflicts
designs_dir = os.path.join(os.path.dirname(__file__), "designs")
app.mount("/files", StaticFiles(directory=designs_dir), name="designs-files")

# In-memory design metadata
DESIGNS = {
    "ui-shadcn": {
        "name": "ui-shadcn",
        "url": "https://ui.shadcn.com/",
        "description": "Design system analysis for the ui.shadcn design system",
    },
    "antd": {
        "name": "antd",
        "url": "https://ant.design/index-cn",
        "description": "Ant Design v5 design tokens and default theme analysis",
    },
    "cloudflare": {
        "name": "cloudflare",
        "url": "https://www.cloudflare.com/",
        "description": "Cloudflare design system analysis",
    },
}

@app.get("/")
async def root():
    return {"message": "signal-foundry-145 API", "docs": "/docs"}

@app.get("/api/designs/")
async def list_designs():
    """List available DESIGN.md files."""
    return {"designs": list(DESIGNS.keys()), "count": len(DESIGNS)}

@app.get("/api/designs/{design_id}")
async def get_design(design_id: str):
    """Get DESIGN.md metadata for a specific design."""
    if design_id not in DESIGNS:
        raise HTTPException(status_code=404, detail=f"Design '{design_id}' not found")
    design_info = DESIGNS[design_id]
    # Note: content served via /files endpoint
    return {"metadata": design_info}

@app.get("/api/designs/file/{design_id}")
async def design_file_design(design_id: str = Path(..., description="Name of the design")):
    """Get DESIGN.md file path information."""
    md_path = os.path.join(designs_dir, f"{design_id}.md")
    if os.path.exists(md_path):
        return {"metadata": DESIGNS[design_id], "md_path": md_path, "exists": True}
    raise HTTPException(status_code=404, detail=f"DESIGN.md not found for '{design_id}'")

# Direct file serving - use /files/{design_id}.md
# e.g., GET /files/ui-shadcn.md returns the markdown content
