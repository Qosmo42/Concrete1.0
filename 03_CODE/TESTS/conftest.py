def pytest_configure(config):
    config.addinivalue_line(
        "markers",
        "release_acceptance: full-release package checks (LaTeX, compiled PDF, ZIP archive) run in parent release directory.",
    )
