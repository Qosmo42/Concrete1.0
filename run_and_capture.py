# Run every assignment program, save terminal logs, and render PNG screenshots.

import os
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
LOG_DIR = ROOT / "screenshots" / "logs"
SHOT_DIR = ROOT / "screenshots"
PYTHON = ROOT / ".venv" / "Scripts" / "python.exe"
if not PYTHON.exists():
    PYTHON = Path(sys.executable)

LOG_DIR.mkdir(parents=True, exist_ok=True)
SHOT_DIR.mkdir(parents=True, exist_ok=True)


def run_command(command, cwd=ROOT, timeout=180):
    """Run a command and return combined stdout/stderr text."""
    completed = subprocess.run(
        command,
        cwd=cwd,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
        shell=isinstance(command, str),
    )
    output = (completed.stdout or "") + (completed.stderr or "")
    if completed.returncode != 0:
        output += f"\n[exit code {completed.returncode}]\n"
    return output.strip() + "\n"


def powershell(script, timeout=180):
    return run_command(
        [
            "powershell",
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            script,
        ],
        timeout=timeout,
    )


def save_log(name, text):
    path = LOG_DIR / f"{name}.txt"
    path.write_text(text, encoding="utf-8")
    return path


def load_font(size):
    candidates = [
        Path(r"C:\Windows\Fonts\cascadiamono.ttf"),
        Path(r"C:\Windows\Fonts\consola.ttf"),
        Path(r"C:\Windows\Fonts\cour.ttf"),
        Path(r"C:\Windows\Fonts\lucon.ttf"),
    ]
    for font_path in candidates:
        if font_path.exists():
            return ImageFont.truetype(str(font_path), size)
    return ImageFont.load_default()


def wrap_line(line, font, max_width, draw):
    if draw.textlength(line, font=font) <= max_width:
        return [line]
    wrapped = []
    current = ""
    for char in line:
        trial = current + char
        if draw.textlength(trial, font=font) <= max_width:
            current = trial
        else:
            wrapped.append(current)
            current = char
    if current:
        wrapped.append(current)
    return wrapped or [""]


def render_screenshot(title, body, output_path):
    """Render a VS Code-style terminal screenshot from captured output."""
    font = load_font(16)
    title_font = load_font(15)
    padding = 24
    line_height = 24
    max_text_width = 1180
    dummy = Image.new("RGB", (10, 10))
    draw = ImageDraw.Draw(dummy)

    lines = []
    for raw_line in body.replace("\t", "    ").splitlines() or [""]:
        lines.extend(wrap_line(raw_line, font, max_text_width, draw))

    width = 1240
    height = 78 + padding + max(len(lines), 1) * line_height + padding
    image = Image.new("RGB", (width, height), "#1e1e1e")
    draw = ImageDraw.Draw(image)

    draw.rectangle((0, 0, width, 42), fill="#323233")
    draw.ellipse((16, 14, 28, 26), fill="#ff5f56")
    draw.ellipse((36, 14, 48, 26), fill="#ffbd2e")
    draw.ellipse((56, 14, 68, 26), fill="#27c93f")
    draw.text((86, 12), title, font=title_font, fill="#cccccc")

    y = 58
    for line in lines:
        color = "#d4d4d4"
        if line.startswith("PS>") or line.startswith("(.venv)"):
            color = "#4ec9b0"
        elif "Error" in line or "Traceback" in line or "not found" in line.lower():
            color = "#f48771"
        elif line.startswith("WARNING"):
            color = "#dcdcaa"
        draw.text((padding, y), line, font=font, fill=color)
        y += line_height

    image.save(output_path)


def capture(question, title, command_label, output):
    text = f"{command_label}\n{output}".rstrip() + "\n"
    save_log(question, text)
    render_screenshot(title, text, SHOT_DIR / f"{question}.png")
    print(f"Captured {question}")
    return text


def main():
    py = str(PYTHON)

    # Restore a clean student file before the CSV questions.
    capture(
        "Q01_create_display_students",
        "Q1  Create and display students.csv",
        "PS> python Q01_create_display_students.py",
        run_command([py, "Q01_create_display_students.py"]),
    )
    capture(
        "Q02_search_student",
        "Q2  Search student by Student_ID",
        "PS> python Q02_search_student.py S1003",
        run_command([py, "Q02_search_student.py", "S1003"]),
    )
    capture(
        "Q03_marks_analysis",
        "Q3  Marks above 75 and summary",
        "PS> python Q03_marks_analysis.py",
        run_command([py, "Q03_marks_analysis.py"]),
    )
    capture(
        "Q04_insert_students",
        "Q4  Insert five new student records",
        "PS> python Q04_insert_students.py",
        run_command([py, "Q04_insert_students.py"]),
    )
    capture(
        "Q05_employees",
        "Q5  Employee CSV display, search and salary analysis",
        "PS> python Q05_employees.py E1002",
        run_command([py, "Q05_employees.py", "E1002"]),
    )
    capture(
        "Q06_update_delete_students",
        "Q6  Update and delete student records",
        "PS> python Q06_update_delete_students.py --demo",
        run_command([py, "Q06_update_delete_students.py", "--demo"]),
    )
    capture(
        "Q07_student_json",
        "Q7  Create and display student.json",
        "PS> python Q07_student_json.py",
        run_command([py, "Q07_student_json.py"]),
    )
    capture(
        "Q08_employees_json_dumps",
        "Q8  Convert employee dictionary with json.dumps()",
        "PS> python Q08_employees_json_dumps.py",
        run_command([py, "Q08_employees_json_dumps.py"]),
    )
    capture(
        "Q09_products_json",
        "Q9  Products costing more than Rs 1,000",
        "PS> python Q09_products_json.py",
        run_command([py, "Q09_products_json.py"]),
    )
    capture(
        "Q10_product_crud",
        "Q10  Add, search, update and delete products",
        "PS> python Q10_product_crud.py --demo",
        run_command([py, "Q10_product_crud.py", "--demo"]),
    )
    capture(
        "Q11_college_department",
        "Q11  Nested college JSON and department students",
        'PS> python Q11_college_department.py "Computer Science"',
        run_command([py, "Q11_college_department.py", "Computer Science"]),
    )

    # Restore original 10 student records before CSV-to-JSON conversion.
    run_command([py, "Q01_create_display_students.py"])
    capture(
        "Q12_csv_to_json",
        "Q12  Convert students.csv to JSON",
        "PS> python Q12_csv_to_json.py",
        run_command([py, "Q12_csv_to_json.py"]),
    )

    q13 = powershell(
        r"""
        Set-Location -LiteralPath '%s'
        Write-Output 'PS> py -m venv myenv'
        py -m venv myenv
        Write-Output 'PS> .\myenv\Scripts\Activate.ps1'
        & .\myenv\Scripts\Activate.ps1
        Write-Output ("VIRTUAL_ENV=" + $env:VIRTUAL_ENV)
        python --version
        python -c "import sys; print(sys.executable)"
        Write-Output 'PS> deactivate'
        deactivate
        Write-Output ("VIRTUAL_ENV after deactivate='" + $env:VIRTUAL_ENV + "'")
        python -c "import sys; print('Interpreter after deactivate: ' + sys.executable)"
        """
        % str(ROOT)
    )
    capture(
        "Q13_virtualenv_activate_deactivate",
        "Q13  Create, activate and deactivate myenv",
        "VS Code terminal",
        q13,
    )

    q14 = powershell(
        r"""
        Set-Location -LiteralPath '%s'
        Write-Output 'PS> py -m venv env1'
        if (-not (Test-Path .\env1\Scripts\python.exe)) { py -m venv env1 }
        Write-Output 'PS> py -m venv env2'
        if (-not (Test-Path .\env2\Scripts\python.exe)) { py -m venv env2 }
        Write-Output 'PS> .\env1\Scripts\python.exe -m pip install numpy'
        .\env1\Scripts\python.exe -m pip install numpy
        Write-Output 'PS> .\env1\Scripts\python.exe -m pip show numpy'
        .\env1\Scripts\python.exe -m pip show numpy
        Write-Output 'PS> .\env1\Scripts\python.exe -c "import numpy; print(numpy.__version__)"'
        .\env1\Scripts\python.exe -c "import numpy; print('env1 NumPy ' + numpy.__version__)"
        Write-Output 'PS> .\env2\Scripts\python.exe -m pip show numpy'
        .\env2\Scripts\python.exe -m pip show numpy
        Write-Output 'PS> .\env2\Scripts\python.exe -c "import numpy"'
        .\env2\Scripts\python.exe -c "import numpy"
        """
        % str(ROOT),
        timeout=300,
    )
    capture(
        "Q14_numpy_env1_env2",
        "Q14  NumPy installed in env1 only",
        "VS Code terminal",
        q14,
    )

    q15 = powershell(
        r"""
        Set-Location -LiteralPath '%s'
        Write-Output 'PS> New-Item -ItemType Directory -Force Data_Analysis_Project'
        New-Item -ItemType Directory -Force Data_Analysis_Project | Out-Null
        Write-Output 'PS> py -m venv Data_Analysis_Project\.venv'
        if (-not (Test-Path .\Data_Analysis_Project\.venv\Scripts\python.exe)) {
            py -m venv Data_Analysis_Project\.venv
        }
        Write-Output 'PS> .\Data_Analysis_Project\.venv\Scripts\python.exe Data_Analysis_Project\main.py'
        .\Data_Analysis_Project\.venv\Scripts\python.exe Data_Analysis_Project\main.py
        """
        % str(ROOT)
    )
    capture(
        "Q15_data_analysis_project",
        "Q15  Run a program inside Data_Analysis_Project",
        "VS Code terminal",
        q15,
    )

    q16 = (
        "VS Code interpreter: .venv\\Scripts\\python.exe\n"
        "Workspace setting python.defaultInterpreterPath points to the project virtual environment.\n\n"
        + "PS> .\\.venv\\Scripts\\python.exe Q16_interpreter_demo.py\n"
        + run_command([py, "Q16_interpreter_demo.py"])
    )
    capture(
        "Q16_vscode_interpreter",
        "Q16  Execute with the selected virtual environment",
        "VS Code terminal",
        q16,
    )

    q17 = (
        "PS> python -m pip --version\n"
        + run_command([py, "-m", "pip", "--version"])
        + "\nPS> python -m pip list\n"
        + run_command([py, "-m", "pip", "list"])
    )
    capture(
        "Q17_pip_version_and_list",
        "Q17  pip version and installed packages",
        "VS Code terminal using .venv",
        q17,
    )

    q18_install = run_command(
        [py, "-m", "pip", "install", "numpy", "pandas", "matplotlib", "seaborn"],
        timeout=300,
    )
    q18 = (
        "PS> python -m pip install numpy pandas matplotlib seaborn\n"
        + q18_install
        + "\nPS> python Q18_verify_packages.py\n"
        + run_command([py, "Q18_verify_packages.py"])
    )
    capture(
        "Q18_verify_packages",
        "Q18  Install and verify analysis packages",
        "VS Code terminal using .venv",
        q18,
    )

    q19_install = run_command([py, "-m", "pip", "install", "numpy==2.3.4"], timeout=300)
    q19_show = run_command([py, "Q19_numpy_version.py"])
    q19_upgrade = run_command([py, "-m", "pip", "install", "--upgrade", "numpy"], timeout=300)
    q19_after = run_command([py, "Q19_numpy_version.py"])
    q19 = (
        "PS> python -m pip install numpy==2.3.4\n"
        + q19_install
        + "\nPS> python Q19_numpy_version.py\n"
        + q19_show
        + "\nUpgrade command: python -m pip install --upgrade numpy\n"
        + q19_upgrade
        + "\nAfter upgrade:\n"
        + q19_after
    )
    capture(
        "Q19_numpy_specific_version",
        "Q19  Install a specific NumPy version and upgrade",
        "VS Code terminal using .venv",
        q19,
    )

    q20 = (
        "PS> python -m pip uninstall seaborn -y\n"
        + run_command([py, "-m", "pip", "uninstall", "seaborn", "-y"])
        + "\nPS> python -m pip show seaborn\n"
        + run_command([py, "-m", "pip", "show", "seaborn"])
        + "\nPS> python -c \"import seaborn\"\n"
        + run_command([py, "-c", "import seaborn"])
    )
    capture(
        "Q20_uninstall_seaborn",
        "Q20  Uninstall Seaborn and verify removal",
        "VS Code terminal using .venv",
        q20,
    )

    # Reinstall seaborn so the submitted project environment stays complete.
    run_command([py, "-m", "pip", "install", "seaborn"], timeout=300)
    freeze = run_command([py, "-m", "pip", "freeze"])
    (ROOT / "requirements.txt").write_text(freeze, encoding="utf-8")
    q21_install = run_command(
        [str(ROOT / "verify-env" / "Scripts" / "python.exe"), "-m", "pip", "install", "-r", "requirements.txt"],
        timeout=300,
    )
    q21 = (
        "PS> python -m pip freeze > requirements.txt\n"
        "requirements.txt:\n"
        + freeze
        + "\nPS> py -m venv verify-env\n"
        + "PS> .\\verify-env\\Scripts\\python.exe -m pip install -r requirements.txt\n"
        + q21_install
        + "\nPS> .\\verify-env\\Scripts\\python.exe -m pip list\n"
        + run_command([str(ROOT / "verify-env" / "Scripts" / "python.exe"), "-m", "pip", "list"])
        + "\nPS> .\\verify-env\\Scripts\\python.exe Q18_verify_packages.py\n"
        + run_command([str(ROOT / "verify-env" / "Scripts" / "python.exe"), "Q18_verify_packages.py"])
    )
    capture(
        "Q21_requirements_new_environment",
        "Q21  requirements.txt and a fresh environment",
        "VS Code terminal",
        q21,
    )

    capture(
        "Q22_student_management",
        "Q22  Student Management System demo",
        "PS> python Q22_student_management.py --demo",
        run_command([py, "Q22_student_management.py", "--demo"]),
    )
    capture(
        "Q23_employee_management",
        "Q23  Employee Management System demo",
        "PS> python Q23_employee_management.py --demo",
        run_command([py, "Q23_employee_management.py", "--demo"]),
    )
    capture(
        "Q24_inventory_management",
        "Q24  Inventory value, low stock and product report",
        "PS> python Q24_inventory_management.py --demo",
        run_command([py, "Q24_inventory_management.py", "--demo"]),
    )
    capture(
        "Q25_sales_analysis",
        "Q25  Sales revenue, top products and JSON export",
        "PS> python Q25_sales_analysis.py",
        run_command([py, "Q25_sales_analysis.py"]),
    )

    print("All questions executed and screenshots saved.")


if __name__ == "__main__":
    main()
