"""Generate both submission files from one snapshot."""

if __name__ == "__main__":
    from .report import report
    from .slides import slides

    report()
    slides()
