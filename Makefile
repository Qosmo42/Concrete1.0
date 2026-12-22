# Rules Ninja: KIE skills
S ?=
.PHONY: help test verify install check version minor release hooks
help:
	@echo "make test                       unit tests for the scripts, tools and templates (Python, offline)"
	@echo "make verify S=<settings.xml>   generate and test every project kind and runtime"
	@echo "make install                   link the skills into ~/.claude/skills"
	@echo "make check | version           consistency of VERSION across plugin.json and Markdown"
	@echo "make minor | release V=1.0.0   version bumps"
	@echo "make hooks                     install the pre-commit hook that counts commits"
test:    ; python3 -W ignore -m unittest discover -s tests -v 2>&1 | tail -n 5
verify:  ; scripts/verify-templates.sh $(S)
install: ; ./install.sh
check:   ; python3 scripts/version.py check && python3 scripts/check-markdown.py
version: ; python3 scripts/version.py sync
minor:   ; python3 scripts/version.py minor
release: ; python3 scripts/version.py release $(V)
hooks:   ; git config core.hooksPath .githooks && echo "pre-commit hook installed"
