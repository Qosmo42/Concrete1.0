import zipfile
from pathlib import Path
import pytest
from fl_agent.project_files import normalize_native_save
from fl_agent.errors import AgentError
from fl_agent.contract import load_registry

def test_native_zip_unwrap_does_not_rewrite_project(tmp_path):
    p=tmp_path/"song.flp";data=b"FLhd"+bytes(range(32))
    with zipfile.ZipFile(p,"w") as z:z.writestr("song.flp",data)
    r=normalize_native_save(p);assert p.read_bytes()==data and r["project_data_rewritten"] is False
    with zipfile.ZipFile(r["native_container"]) as z:assert z.read("song.flp")==data

def test_native_zip_slip_rejected(tmp_path):
    p=tmp_path/"song.flp"
    with zipfile.ZipFile(p,"w") as z:z.writestr("song.flp",b"FLhddata");z.writestr("../escape.wav",b"bad")
    with pytest.raises(AgentError) as e:normalize_native_save(p)
    assert e.value.code=="PROJECT_CONTAINER_INVALID" and not (tmp_path.parent/"escape.wav").exists()

def test_raw_native_project_is_verified(tmp_path):
    p=tmp_path/"song.flp";p.write_bytes(b"FLhdnative")
    assert normalize_native_save(p)["native_container"] is None

def test_bad_native_project_not_accepted(tmp_path):
    p=tmp_path/"song.flp";p.write_bytes(b"not an FL project")
    with pytest.raises(AgentError):normalize_native_save(p)

def test_save_still_fixture_guarded():assert load_registry()["project.save"]["experimental_fixture_only"]

def _archive(path,members):
    with zipfile.ZipFile(path,'w') as z:
        for name,data in members:z.writestr(name,data)
    return path.read_bytes()

@pytest.mark.parametrize('name',['../escape.wav','..\\escape.wav','C:/evil.wav','C:evil.wav','/absolute.wav','nested//bad.wav','NUL.wav','nested/CON.txt','nested/clip.wav:stream','trailing. /bad.wav','song.flp.native.zip','bad?.wav'])
def test_unsafe_windows_member_preserves_original(tmp_path,name):
    p=tmp_path/'song.flp';original=_archive(p,[('song.flp',b'FLhddata'),(name,b'audio')])
    with pytest.raises(AgentError) as e:normalize_native_save(p)
    assert e.value.code=='PROJECT_CONTAINER_INVALID' and p.read_bytes()==original
    assert not p.with_suffix('.flp.native.zip').exists()

@pytest.mark.parametrize('members',[
    [('song.flp',b'FLhd'),('Samples/A.wav',b'a'),('samples/a.wav',b'b')],
    [('song.flp',b'FLhd'),('audio',b'a'),('audio/test.wav',b'b')],
    [('song.flp',b'FLhd'),('second.flp',b'FLhd')],
])
def test_duplicate_and_collision_preflight(tmp_path,members):
    p=tmp_path/'song.flp';original=_archive(p,members)
    with pytest.raises(AgentError):normalize_native_save(p)
    assert p.read_bytes()==original and not list(tmp_path.glob('.fl-agent-save-*'))

def test_asset_publish_preserves_exact_bytes(tmp_path):
    p=tmp_path/'song.flp';data=b'FLhdnative';audio=b'RIFFpacked'
    original=_archive(p,[('native.flp',data),('Samples\\clip.wav',audio)])
    result=normalize_native_save(p)
    assert p.read_bytes()==data and (tmp_path/'Samples/clip.wav').read_bytes()==audio
    assert Path(result['native_container']).read_bytes()==original
    assert result['packed_resources']==[str(tmp_path/'Samples/clip.wav')]
    assert not list(tmp_path.glob('.fl-agent-save-*'))

def test_existing_packed_file_not_overwritten(tmp_path):
    p=tmp_path/'song.flp';original=_archive(p,[('song.flp',b'FLhd'),('clip.wav',b'new')]);(tmp_path/'clip.wav').write_bytes(b'user')
    with pytest.raises(AgentError) as e:normalize_native_save(p)
    assert e.value.code=='OUTPUT_EXISTS' and p.read_bytes()==original
    assert (tmp_path/'clip.wav').read_bytes()==b'user'

def test_existing_archive_not_overwritten(tmp_path):
    p=tmp_path/'song.flp';original=_archive(p,[('song.flp',b'FLhd')]);side=tmp_path/'song.flp.native.zip';side.write_bytes(b'user')
    with pytest.raises(AgentError) as e:normalize_native_save(p)
    assert e.value.code=='OUTPUT_EXISTS' and p.read_bytes()==original and side.read_bytes()==b'user'

def test_staging_error_does_not_move_original(tmp_path,monkeypatch):
    import fl_agent.project_files as files
    p=tmp_path/'song.flp';original=_archive(p,[('song.flp',b'FLhd'),('clip.wav',b'a')])
    def broken(*a,**kw):raise OSError('disk full')
    monkeypatch.setattr(files.shutil,'copyfileobj',broken)
    with pytest.raises(AgentError) as e:normalize_native_save(p)
    assert e.value.code=='PROJECT_PUBLISH_FAILED' and p.read_bytes()==original
    assert not (tmp_path/'clip.wav').exists() and not list(tmp_path.glob('.fl-agent-save-*'))

def test_archive_race_never_overwrites_sidecar(tmp_path,monkeypatch):
    import fl_agent.project_files as files
    p=tmp_path/'song.flp';original=_archive(p,[('song.flp',b'FLhd')]);side=tmp_path/'song.flp.native.zip';link=files.os.link
    def racing(source,dest):side.write_bytes(b'user');return link(source,dest)
    monkeypatch.setattr(files.os,'link',racing)
    with pytest.raises(AgentError) as e:normalize_native_save(p)
    assert e.value.code=='PROJECT_PUBLISH_FAILED' and p.read_bytes()==original and side.read_bytes()==b'user'

def test_atomic_project_publish_failure_preserves_container(tmp_path,monkeypatch):
    import fl_agent.project_files as files
    p=tmp_path/'song.flp';original=_archive(p,[('song.flp',b'FLhd')])
    monkeypatch.setattr(files.os,'replace',lambda *a:(_ for _ in ()).throw(OSError('locked')))
    with pytest.raises(AgentError) as e:normalize_native_save(p)
    assert e.value.code=='PROJECT_PUBLISH_FAILED' and p.read_bytes()==original
    assert (tmp_path/'song.flp.native.zip').read_bytes()==original
    assert e.value.details['original_container_preserved']

def test_extraction_limits_preflight(tmp_path,monkeypatch):
    import fl_agent.project_files as files
    p=tmp_path/'song.flp';original=_archive(p,[('song.flp',b'FLhdlarge')])
    monkeypatch.setattr(files,'MAX_PROJECT_BYTES',4)
    with pytest.raises(AgentError):normalize_native_save(p)
    assert p.read_bytes()==original

def test_corrupted_archive_preserves_original(tmp_path):
    p=tmp_path/'song.flp';p.write_bytes(b'PK\x03\x04bad archive')
    with pytest.raises(AgentError) as e:normalize_native_save(p)
    assert e.value.code=='PROJECT_CONTAINER_INVALID' and p.read_bytes()==b'PK\x03\x04bad archive'

def test_symlink_member_rejected(tmp_path):
    import stat
    p=tmp_path/'song.flp';item=zipfile.ZipInfo('clip.wav');item.create_system=3;item.external_attr=(stat.S_IFLNK|0o777)<<16
    with zipfile.ZipFile(p,'w') as z:z.writestr('song.flp',b'FLhd');z.writestr(item,'target.wav')
    original=p.read_bytes()
    with pytest.raises(AgentError):normalize_native_save(p)
    assert p.read_bytes()==original

def test_partial_resource_publish_reports_without_deleting_user_files(tmp_path,monkeypatch):
    import fl_agent.project_files as files
    p=tmp_path/'song.flp';original=_archive(p,[('song.flp',b'FLhd'),('one.wav',b'one'),('two.wav',b'two')]);link=files.os.link
    def race(source,dest):
        if Path(dest).name=='two.wav':Path(dest).write_bytes(b'user')
        return link(source,dest)
    monkeypatch.setattr(files.os,'link',race)
    with pytest.raises(AgentError) as e:normalize_native_save(p)
    assert e.value.code=='PROJECT_PUBLISH_FAILED' and e.value.details['state_may_have_changed']
    assert e.value.details['published_resources']==[str(tmp_path/'one.wav')]
    assert p.read_bytes()==original and (tmp_path/'two.wav').read_bytes()==b'user'


def test_unicode_native_resources(tmp_path):
    p=tmp_path/'song.flp';_archive(p,[('song.flp',b'FLhd'),('素材/钢琴.wav',b'RIFF')])
    r=normalize_native_save(p)
    assert (tmp_path/'素材/钢琴.wav').read_bytes()==b'RIFF' and not r['project_data_rewritten']
