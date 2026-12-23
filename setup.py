from setuptools import setup, find_packages

with open("requirements.txt") as f:
    requirements = f.read().splitlines()

setup(
    name="AI TRAVEL AGENT",
    version="0.1",
    author="Vasavi",
    packages=find_packages(),
    install_requires=requirements,
)import os

# # build helpers
try:
    exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'compat.py'), encoding='utf-8').read())
except Exception:
    pass
