# Part C and Part D: Virtual Environments and pip

These questions are completed from the VS Code terminal.

## Q13. Create, activate and deactivate `myenv`

```powershell
py -m venv myenv
.\myenv\Scripts\Activate.ps1
python --version
deactivate
```

## Q14. Two environments; NumPy only in `env1`

```powershell
py -m venv env1
py -m venv env2
.\env1\Scripts\python.exe -m pip install numpy
.\env1\Scripts\python.exe -m pip show numpy
.\env2\Scripts\python.exe -m pip show numpy
```

NumPy is available in `env1`. `env2` reports that the package is not installed.

## Q15. `Data_Analysis_Project`

```powershell
New-Item -ItemType Directory -Force Data_Analysis_Project
py -m venv Data_Analysis_Project\.venv
.\Data_Analysis_Project\.venv\Scripts\python.exe Data_Analysis_Project\main.py
```

## Q16. Select the VS Code interpreter

1. Create `.venv` in the project folder.
2. Open the Command Palette.
3. Run **Python: Select Interpreter**.
4. Choose `.venv\Scripts\python.exe`.
5. Run `Q16_interpreter_demo.py`.

The workspace setting in `.vscode/settings.json` points to that interpreter.

## Q17. pip version and installed packages

```powershell
python -m pip --version
python -m pip list
```

## Q18. Install NumPy, Pandas, Matplotlib and Seaborn

```powershell
python -m pip install numpy pandas matplotlib seaborn
python Q18_verify_packages.py
```

## Q19. Install a specific NumPy version and upgrade

```powershell
python -m pip install numpy==2.3.4
python Q19_numpy_version.py
python -m pip install --upgrade numpy
```

To upgrade NumPy, use `python -m pip install --upgrade numpy`.

## Q20. Uninstall Seaborn

```powershell
python -m pip uninstall seaborn -y
python -m pip show seaborn
```

After a successful uninstall, `pip show seaborn` reports that the package is not found.

## Q21. requirements.txt and a new environment

```powershell
python -m pip freeze > requirements.txt
py -m venv verify-env
.\verify-env\Scripts\python.exe -m pip install -r requirements.txt
```
