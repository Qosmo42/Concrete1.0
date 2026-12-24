"""Run python -I kit/tests/production_test.py [--luau path] [--index vault.json]."""

from pathlib import Path
import argparse, sys, tempfile, subprocess, json, xml.etree.ElementTree as ET

kit = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(kit / "production"))
import design, spectacle, compiler, vault

p = argparse.ArgumentParser()
p.add_argument("--luau")
p.add_argument("--index")
args = p.parse_args()
for family in design.FAMILIES:
    for arena in (False, True):
        s = design.make(family)
        if arena:
            s = spectacle.apply(s, family)
        last = 0
        for profile in compiler.PROFILES:
            spec, report = compiler.compile_spec(s, profile)
            assert len(spec["layers"]) >= last
            last = len(spec["layers"])
            assert all(
                k in spec["geometry"] for k in {l["mesh"] for l in spec["layers"] if l["kind"] == "mesh"}
            )
            assert report["peak"].get("particles", 0) <= sum(l.get("count", 0) for l in spec["layers"])
        with tempfile.TemporaryDirectory() as td:
            out = Path(td)
            compiler.package(spec, out)
            xml = ET.parse(out / (spec["name"] + ".rbxmx"))
            code = {
                i.find("Properties/string").text: i.find("Properties/ProtectedString").text
                for i in xml.findall('.//Item[@class="ModuleScript"]')
            }
            chunks = [
                code[n].split("[", 2)[2].rsplit("]", 2)[0] for n in sorted(code) if n.startswith("Data")
            ]
            assert json.loads("".join(chunks)) == spec
        print(family, "arena" if arena else "standard", last, "layers passed")
if args.index:
    idx = json.loads(Path(args.index).read_text(encoding="utf8"))
    card = vault.search(idx, "lightning", kind="Texture card")[0]
    s = design.make("ice")
    l = next(x for x in s["layers"] if x["kind"] == "particles")
    l["vault"] = card["id"]
    low,report = compiler.compile_spec(s, "low_mobile", idx)
    # A lone burst is an essential cue, including its approved texture.
    assert report["bindings"][0]["texture"]==card["texture"]
    assert any(x["kind"]=="particles" and x["rank"]==0 and x["count"]>=1 for x in low["layers"])
    assert compiler.compile_spec(s, "mobile", idx)[1]["bindings"][0]["texture"] == card["texture"]
    if vault.search(idx, "6ba04ca44824"):
        l.update(vault="6ba04ca44824", emitterRef="2")
        assert (
            compiler.compile_spec(s, "desktop", idx)[1]["bindings"][0]["texture"]
            == "rbxassetid://16431771159"
        )
    print("Vault bindings passed")
if args.luau:
    code = (
        (kit / "tests/mock_roblox.luau").read_text(encoding="utf8")
        + """
local maskWrites,maskClears=0,0
game._services.AssetService={CreateEditableImage=function(_,opts)
    assert(opts.Size.X==2)
    return {WritePixelsBuffer=function(_,pos,size,buf)
        assert(buffer.len(buf)==16 and buffer.readu8(buf,3)==0 and buffer.readu8(buf,7)==85)
        assert(buffer.readu8(buf,11)==170 and buffer.readu8(buf,15)==255)
        maskWrites+=1
    end,Destroy=function() maskClears+=1 end}
end}
Content={fromObject=function(t) return t end}
local R=(function()
"""
        + (kit / "runtime/VFXTimeline.luau").read_text(encoding="utf8")
        + "\nend)()\n"
        + (kit / "tests/production_mock.luau").read_text(encoding="utf8")
    )
    with tempfile.TemporaryDirectory() as td:
        test = Path(td) / "test.luau"
        test.write_text(code, encoding="utf8")
        subprocess.run([args.luau, str(test)], check=True)
