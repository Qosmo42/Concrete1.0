"""FastAPI core for Atlas Engine."""

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(
    title="Atlas Engine",
    version="0.1.0",
    description="Blender 5.3 workflows as Agent Skills",
)

# CORS for agent tooling origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["health"])
async def health_check():
    """Health check endpoint."""
    return {"status": "ok", "service": "atlas-engine-145", "version": "0.1.0"}


@app.get("/", tags=["root"])
async def root():
    """Root endpoint — returns API info."""
    return {
        "message": "Atlas Engine API",
        "documentation": "/docs",
        "version": "0.1.0",
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
