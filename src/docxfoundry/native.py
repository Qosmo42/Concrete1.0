"""Optional automation of an isolated desktop Word instance for trusted files."""

import sys
from contextlib import contextmanager
from pathlib import Path


@contextmanager
def _word():
    if sys.platform != "win32":
        raise RuntimeError("Requires Microsoft Word on Windows")
    import pythoncom
    from win32com.client import DispatchEx

    pythoncom.CoInitialize()
    app = None
    try:
        app = DispatchEx("Word.Application")
        app.Visible = False
        app.DisplayAlerts = 0
        app.AutomationSecurity = 3
        yield app
    except pythoncom.com_error as exc:
        raise RuntimeError(f"Microsoft Word: {exc}") from exc
    finally:
        try:
            if app is not None:
                app.Quit(0)
        finally:
            pythoncom.CoUninitialize()


@contextmanager
def _open(app, path: Path, *, readonly=True):
    doc = app.Documents.Open(str(path.resolve()), False, readonly, False)
    try:
        yield doc
    finally:
        doc.Close(0)


def reflow_pdf(source: Path, dest: Path):
    """Use desktop Word's PDF Reflow. The original PDF is opened read-only."""
    with _word() as app, _open(app, source) as doc:
        doc.SaveAs2(str(dest.resolve()), 16, AddToRecentFiles=False)


def publish(path: Path, pdf: Path, insert: Path | None, bookmark: str | None):
    with _word() as app:
        with _open(app, path, readonly=False) as doc:
            if insert and bookmark:
                if not doc.Bookmarks.Exists(bookmark):
                    raise ValueError("Unknown bookmark")
                target = doc.Bookmarks(bookmark).Range
                target.Text = ""
                target.InsertFile(
                    str(insert.resolve()), ConfirmConversions=False, Link=False, Attachment=False
                )
            doc.Repaginate()
            doc.Fields.Update()
            for toc in doc.TablesOfContents:
                toc.Update()
            for figures in doc.TablesOfFigures:
                figures.Update()
            doc.Repaginate()
            for toc in doc.TablesOfContents:
                toc.UpdatePageNumbers()
            doc.Save()
        with _open(app, path) as doc:
            doc.Repaginate()
            # PDF, print optimisation, heading bookmarks and document structure tags.
            doc.ExportAsFixedFormat(
                str(pdf.resolve()), 17, False, 0, 0, 1, 1, 0, False, True, 1, True, True, False
            )


def compare_documents(original: Path, revised: Path, dest: Path, author: str):
    """Return Word's native legal blackline as an editable manuscript."""
    with _word() as app, _open(app, original) as before, _open(app, revised) as after:
        if before.Revisions.Count or after.Revisions.Count:
            raise ValueError("Resolve tracked changes in both inputs before native comparison")
        comparison = app.CompareDocuments(
            before,
            after,
            Destination=2,
            RevisedAuthor=author,
        )
        try:
            comparison.SaveAs2(str(dest.resolve()), FileFormat=16, AddToRecentFiles=False)
        finally:
            comparison.Close(0)


def finish_review(copy: Path, decision: str, remove_comments: bool):
    """Resolve revisions and comments with desktop Word on a disposable copy."""
    with _word() as app, _open(app, copy, readonly=False) as doc:
        if decision == "accept":
            doc.AcceptAllRevisions()
        elif decision == "reject":
            doc.RejectAllRevisions()
        if remove_comments:
            doc.DeleteAllComments()
        doc.Save()
