"""Foundation tests: package imports, configuration, logging and the CLI.

These are the tests that would catch the project being broken in a way nothing else
notices. Every other test file imports the thing it tests, so a module that fails to
import takes its own test file out of the run *silently* - the suite goes green while
the module is dead. The sweep in :func:`test_every_module_imports` closes that hole by
importing the whole tree explicitly.

The CLI tests are about honesty rather than features. The commands that are not built
yet are the interesting ones: the contract is that they report the gap and exit non-zero,
because a stub that returns 0 turns "not implemented" into "worked" for any script
wrapped around it.
"""

from __future__ import annotations

import argparse
import importlib
import json
import logging
import pkgutil

import pytest

import apexrl
from apexrl import cli
from apexrl.utils.config import BUNDLE_DEFAULTS, ConfigError, load_config
from apexrl.utils.logging_utils import get_logger, setup_logging

# ----------------------------------------------------------------- imports


def test_the_package_exposes_a_version():
    assert apexrl.__version__


def test_every_subpackage_imports():
    """Walk the whole tree; a module that cannot import must fail loudly here."""
    failures: list[str] = []
    for info in pkgutil.walk_packages(apexrl.__path__, prefix="apexrl."):
        try:
            importlib.import_module(info.name)
        except Exception as exc:  # noqa: BLE001 - the point is to report any failure
            failures.append(f"{info.name}: {exc!r}")
    assert not failures, "modules failed to import: " + "; ".join(failures)


@pytest.mark.parametrize(
    "module",
    [
        "apexrl.cli",
        "apexrl.utils.config",
        "apexrl.utils.logging_utils",
        "apexrl.utils.paths",
        "apexrl.racing",
        "apexrl.mock",
        "apexrl.tracks",
        "apexrl.telemetry",
        "apexrl.control",
        "apexrl.environment",
    ],
)
def test_a_key_module_is_importable_by_name(module):
    assert importlib.import_module(module) is not None


# ----------------------------------------------------------------- config


def test_every_registered_bundle_is_listed_and_loadable_when_complete():
    from apexrl.utils.config import BUNDLE_FILES

    for bundle in BUNDLE_FILES:
        # Not every bundle is self-sufficient (racing alone has no telemetry endpoint),
        # so this asserts registration and that a load either works or fails loudly
        # rather than returning a silently empty config.
        try:
            config = load_config(bundle)
        except ConfigError:
            continue
        assert config.as_dict()


def test_the_dashboard_bundle_loads_and_is_read_only():
    config = load_config("dashboard")
    assert config.get_path("dashboard.readonly") is True
    assert config.get_path("dashboard.server.host") == "127.0.0.1"


def test_the_dashboard_reads_the_same_telemetry_port_the_game_sends_to():
    # Two readers on one UDP port means one of them silently receives nothing, so the
    # dashboard must not be free to name its own port.
    config = load_config("dashboard")
    assert config.get_path("dashboard.telemetry.port") == config.get_path("telemetry.port")
    assert config.get_path("dashboard.telemetry.ip") == config.get_path("telemetry.ip")


def test_the_dashboard_fallback_is_safe_without_a_config_file():
    fallback = BUNDLE_DEFAULTS["dashboard"]["dashboard"]
    # A missing file must not turn a read-only display into a writable one, for the same
    # reason the controller fallback keeps AI disabled.
    assert fallback["readonly"] is True
    assert fallback["server"]["host"] == "127.0.0.1"
    assert fallback["server"]["open_browser"] is False


def test_the_default_bundle_still_carries_the_dashboard_section():
    assert load_config("default").get_path("dashboard.readonly") is True


def test_the_controller_is_still_ai_disabled_through_the_config_bundle():
    # The single most important default in the project: no configuration file may leave
    # the AI enabled.
    assert load_config("default").get_path("controller.safety.ai_enabled") is False


# ----------------------------------------------------------------- logging


def test_setup_logging_creates_a_log_file_under_the_project(capsys):
    path = setup_logging(force=True)
    get_logger("foundation").info("hello from the foundation test")
    for handler in logging.getLogger("apexrl").handlers:
        handler.flush()
    assert path.is_file()
    assert "hello from the foundation test" in path.read_text(encoding="utf-8", errors="ignore")


def test_a_log_line_carries_timestamp_level_module_and_message(capsys):
    setup_logging(force=True)
    get_logger("apexrl.foundation.format").warning("format check")
    captured = capsys.readouterr()
    line = captured.err.strip().splitlines()[-1]
    assert "WARNING" in line
    assert "apexrl.foundation.format" in line
    assert "format check" in line
    # Timestamp: leading YYYY-MM-DD HH:MM:SS.
    assert line[:4].isdigit() and "-" in line[:10] and ":" in line


def test_the_console_log_does_not_go_to_stdout(capsys):
    # stdout carries CLI data (config dumps, --json), so a log line there corrupts a
    # redirected file. This is a regression guard for that.
    setup_logging(force=True)
    get_logger("apexrl.foundation.stream").error("stderr only")
    captured = capsys.readouterr()
    assert "stderr only" in captured.err
    assert "stderr only" not in captured.out


def test_repeated_setup_does_not_duplicate_handlers():
    setup_logging(force=True)
    first = len(logging.getLogger("apexrl").handlers)
    setup_logging(force=True)
    setup_logging(force=True)
    assert len(logging.getLogger("apexrl").handlers) == first


# ----------------------------------------------------------------- CLI


def test_the_parser_exposes_every_documented_command():
    parser = cli.build_parser()
    help_text = parser.format_help()
    for command in ("config", "mock", "telemetry", "train", "evaluate", "dashboard"):
        assert command in help_text


def test_help_exits_cleanly(capsys):
    with pytest.raises(SystemExit) as excinfo:
        cli.main(["--help"])
    assert excinfo.value.code == 0
    assert "usage: apexrl" in capsys.readouterr().out


def test_version_exits_cleanly(capsys):
    with pytest.raises(SystemExit) as excinfo:
        cli.main(["--version"])
    assert excinfo.value.code == 0
    assert apexrl.__version__ in capsys.readouterr().out


def test_bare_invocation_prints_help_and_reports_a_usage_error(capsys):
    assert cli.main([]) == cli.EXIT_USAGE
    assert "usage: apexrl" in capsys.readouterr().out


def test_an_unknown_command_is_a_usage_error():
    with pytest.raises(SystemExit) as excinfo:
        cli.main(["not-a-command"])
    assert excinfo.value.code == cli.EXIT_USAGE


@pytest.mark.parametrize("command", ["train", "evaluate", "dashboard"])
def test_an_unimplemented_command_says_so_and_exits_non_zero(command, capsys):
    # The core honesty contract: a command that does not exist must not exit 0.
    code = cli.main([command])
    out = capsys.readouterr().out
    assert code == cli.EXIT_NOT_IMPLEMENTED
    assert code != cli.EXIT_OK
    assert "NOT IMPLEMENTED" in out
    # It should also point at what does work, so the message is a status report.
    assert "apexrl mock" in out


@pytest.mark.parametrize("command", ["train", "evaluate", "dashboard"])
def test_an_unimplemented_command_names_the_module_it_will_live_in(command, capsys):
    cli.main([command])
    assert cli.PENDING_SUBSYSTEMS[command] in capsys.readouterr().out


def test_config_command_returns_success(capsys):
    assert cli.main(["config", "--check"]) == cli.EXIT_OK
    assert "valid" in capsys.readouterr().out


def test_config_command_reads_a_single_key(capsys):
    assert cli.main(["config", "--key", "telemetry.port"]) == cli.EXIT_OK
    assert capsys.readouterr().out.strip().endswith("20777")


def test_config_command_reports_a_missing_key_as_an_error(capsys):
    assert cli.main(["config", "--key", "nope.nope"]) == cli.EXIT_ERROR
    assert "no such key" in capsys.readouterr().err


def test_mock_command_runs_and_labels_itself_as_simulation(capsys):
    assert cli.main(["mock", "--steps", "200"]) == cli.EXIT_OK
    out = capsys.readouterr().out
    # A simulation number must never be mistakable for an F1 2021 result.
    assert "SIMULATION ONLY" in out
    assert "not F1 2021 results" in out


def test_mock_command_json_output_is_parseable_and_keeps_logs_off_stdout(capsys):
    assert cli.main(["--json", "mock", "--steps", "200"]) == cli.EXIT_OK
    payload = json.loads(capsys.readouterr().out)
    assert payload["mode"].startswith("MOCK")
    assert payload["summary"]["frames"] == 200


def test_json_flag_works_before_and_after_the_subcommand(capsys):
    # argparse does not inherit parent flags into subparsers, and a plain re-declaration
    # would let the subparser's default clobber the global one, so `apexrl --json mock`
    # would silently print YAML. Both positions must agree.
    assert cli.main(["--json", "config", "--key", "telemetry.port"]) == cli.EXIT_OK
    assert capsys.readouterr().out.strip().endswith("20777")

    assert cli.main(["config", "--key", "telemetry.port", "--json"]) == cli.EXIT_OK
    assert json.loads(capsys.readouterr().out) == 20777


def test_telemetry_command_reports_the_endpoint_without_claiming_a_live_session(capsys):
    assert cli.main(["telemetry"]) == cli.EXIT_OK
    out = capsys.readouterr().out
    assert "20777" in out
    assert "not implemented" in out


def test_every_command_is_wired_to_a_handler():
    """No command may exist without a callable behind it."""
    parser = cli.build_parser()
    # Filter on the action type rather than on "has choices": --log-level also has
    # choices, but it is a plain list rather than a mapping of subparsers.
    subparsers = [
        action
        for action in parser._actions
        if isinstance(action, argparse._SubParsersAction)
    ]
    assert subparsers, "no subparsers registered"
    commands = subparsers[0].choices
    assert set(commands) == set(cli.PENDING_SUBSYSTEMS) | {"config", "mock", "telemetry"}
    for name, subparser in commands.items():
        assert callable(subparser.get_default("func")), f"{name} has no handler"
