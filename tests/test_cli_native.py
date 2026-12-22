import json
from pathlib import Path
import pytest
from fl_agent.cli import main,parser

@pytest.mark.parametrize("argv",[["channel","set","--pid","123","--json",'{"index":0,"values":{"volume":.5}}'],["plugin","parameter","set","--pid","123","--json","{}"],["pattern","steps","get","--pid","123"],["render","master","--pid","123"],["assets","search","kick"],["batch","validate","--json",'{"steps":[]}']])
def test_parser_surface(argv):assert parser().parse_args(argv)

def test_capabilities_json_stdout(capsys):
    assert main(["capabilities"])==0
    r=json.loads(capsys.readouterr().out);assert r["result"]["overall_acceptance"]=="incomplete"
    assert r["result"]["operations"]["render.master"]["implementation"]=="unsupported"

def test_unknown_render_error(capsys):
    assert main(["render","master","--pid","123"])==1
    assert json.loads(capsys.readouterr().out)["error"]["code"]=="UNSUPPORTED_OPERATION"

def test_no_nan_json(capsys):
    assert main(["channel","set","--pid","123","--json",'{"index":0,"values":{"volume":NaN}}'])==1
    assert json.loads(capsys.readouterr().out)["error"]["code"]=="INVALID_JSON"

def test_no_ui_or_keyboard_automation_in_native():
    root=Path(__file__).parents[1]
    source=(root/"native/bridge.cpp").read_text()+(root/"native/injector.cpp").read_text()
    for symbol in ("SendInput","keybd_event","mouse_event","SetForegroundWindow","SetCursorPos","BM_CLICK","WM_COMMAND","SendMessageW"):
        assert symbol not in source
    assert "WH_GETMESSAGE" in source and "RegisterWindowMessageW" in source
    assert "PIPE_REJECT_REMOTE_CLIENTS" in source

def test_no_unsafe_piano_roll_method_exposed_in_native():
    source=(Path(__file__).parents[1]/"native/bridge.cpp").read_text()
    assert '{"runPRScript"' not in source and '{"storePRScript"' not in source
    assert "engineMatches" in source
