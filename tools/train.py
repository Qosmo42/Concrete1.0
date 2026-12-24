"""Run training.ipynb headlessly using the project's Python environment."""

import nbformat
from nbclient import NotebookClient

from anirank.settings import DATA, ROOT


def main():
    notebook = nbformat.read(ROOT / "training.ipynb", as_version=4)
    client = NotebookClient(
        notebook,
        timeout=1200,
        kernel_name="python3",
        resources={"metadata": {"path": str(ROOT)}},
    )
    for cell in notebook.cells:
        if cell.cell_type == "code":
            cell.outputs = []
            cell.execution_count = None

    def progress(cell, cell_index):
        if cell.cell_type == "markdown":
            print(cell.source.splitlines()[0], flush=True)

    client.on_cell_start = progress
    client.execute()
    destination = DATA / "training.executed.ipynb"
    nbformat.write(notebook, destination)
    print(f"Saved {destination}")


if __name__ == "__main__":
    main()
