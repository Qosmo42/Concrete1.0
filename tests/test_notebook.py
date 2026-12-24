import nbformat

from anirank.settings import ROOT


def test_training_notebook():
    notebook = nbformat.read(ROOT / "training.ipynb", as_version=4)
    nbformat.validate(notebook)
    cells = [cell for cell in notebook.cells if cell.cell_type == "code"]
    assert cells
    for cell in cells:
        compile(cell.source, "training.ipynb", "exec")
        assert all(output.output_type != "error" for output in cell.outputs)
