import base64
from io import BytesIO
import os
import time
from unittest.mock import Mock
import pytest
from fastapi.testclient import TestClient
from PIL import Image
import app as module
from imaging import MAX_BYTES, InvalidPhoto, make_thumbnail
from stores import get_store

TOKEN='test-only-token-of-at-least-24-characters'

def picture(width=1000,height=500):
    out=BytesIO();Image.new('RGB',(width,height),(220,40,80)).save(out,'PNG');return out.getvalue()

@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv('PHOTO_BACKEND','memory')
    monkeypatch.setenv('LAB_ACCESS_TOKEN',TOKEN)
    get_store.cache_clear()
    with TestClient(module.app) as c:yield c
    get_store.cache_clear()

def upload(c,**extra):
    return c.post('/upload',headers={'X-Lab-Token':TOKEN},json={'image_base64':base64.b64encode(picture()).decode(),**extra})

def test_complete_private_photo_roundtrip(client):
    r=upload(client);assert r.status_code==201
    item=r.json();assert item['thumbnail_width']==512 and item['thumbnail_height']==256
    store=get_store();assert len(store.objects)==2
    assert store.get_object(item['original_key'])==picture()
    h={'X-Lab-Token':TOKEN}
    assert client.get('/photos/'+item['id'],headers=h).json()['sha256']==item['sha256']
    thumb=client.get('/photos/'+item['id']+'/thumbnail',headers=h)
    assert thumb.status_code==200 and thumb.content[:8]==b'\x89PNG\r\n\x1a\n'
    assert client.get('/photos/'+item['id']+'/thumbnail').status_code==401

def test_public_page_and_health_do_not_need_token(client):
    assert client.get('/').status_code==200
    assert client.get('/health').json()['backend']=='memory'

def test_wrong_or_missing_token_is_rejected(client):
    assert client.post('/upload',json={}).status_code==401
    assert client.post('/upload',json={},headers={'X-Lab-Token':'wrong'}).status_code==401

def test_missing_configuration_fails_closed(client,monkeypatch):
    monkeypatch.delenv('LAB_ACCESS_TOKEN')
    assert client.post('/upload',json={}).status_code==503

def test_non_image_and_malformed_json(client):
    h={'X-Lab-Token':TOKEN}
    assert client.post('/upload',json={'image_base64':'not base64'},headers=h).status_code==400
    assert client.post('/upload',json={'image_base64':base64.b64encode(b'hello').decode()},headers=h).status_code==400
    assert client.post('/upload',json=[],headers=h).status_code==400

def test_request_body_is_bounded(client):
    assert client.post('/upload',content=b'x'*(3*1024*1024+1),headers={'X-Lab-Token':TOKEN}).status_code==413

def test_decoded_image_size_is_bounded():
    with pytest.raises(InvalidPhoto):make_thumbnail(b'x'*(MAX_BYTES+1))

def test_grayscale_version_gate_and_colour_preservation(client):
    r=upload(client,grayscale=True)
    if not module.FEATURE_GRAYSCALE:
        assert r.status_code==400
    else:
        assert r.status_code==201
        store=get_store();record=r.json()
        original=Image.open(BytesIO(store.get_object(record['original_key']))).getpixel((0,0))
        processed=Image.open(BytesIO(store.get_object(record['thumbnail_key']))).getpixel((0,0))
        assert len(set(original))>1 and len(set(processed))==1

def test_expired_record_not_served(client):
    record=upload(client).json();store=get_store();record['expiresAt']=int(time.time())-1;store.put_record(record)
    assert client.get('/photos/'+record['id'],headers={'X-Lab-Token':TOKEN}).status_code==404

def test_storage_failure_is_not_reported_as_success(client,monkeypatch):
    monkeypatch.setattr(get_store(),'put_record',Mock(side_effect=RuntimeError('test storage outage')))
    assert upload(client).status_code==502

def test_no_genai_call_on_upload(client):
    # No analysis field means no claim that the upload used AI.
    assert 'analysis' not in upload(client).json()


def test_genai_result_is_persisted_and_cached(client,monkeypatch):
    import genai
    monkeypatch.setattr(module,'GENAI_ENABLED',True)
    provider=Mock(return_value='A red synthetic test image.')
    monkeypatch.setattr(genai,'analyse_image',provider)
    record=upload(client).json();h={'X-Lab-Token':TOKEN};path='/photos/'+record['id']+'/analyse'
    assert provider.call_count==0
    assert client.post(path).status_code==401
    response=client.post(path,headers=h)
    assert response.status_code==200
    assert response.json()['analysis']=='A red synthetic test image.'
    assert client.get('/photos/'+record['id'],headers=h).json()['analysis']=='A red synthetic test image.'
    assert client.post(path,headers=h).status_code==200
    assert provider.call_count==1

def test_genai_failure_preserves_photo(client,monkeypatch):
    import genai
    monkeypatch.setattr(module,'GENAI_ENABLED',True)
    monkeypatch.setattr(genai,'analyse_image',Mock(side_effect=RuntimeError('model quota')))
    record=upload(client).json();h={'X-Lab-Token':TOKEN}
    assert client.post('/photos/'+record['id']+'/analyse',headers=h).status_code==502
    assert client.get('/photos/'+record['id']+'/thumbnail',headers=h).status_code==200

def test_genai_disabled_or_missing_photo(client,monkeypatch):
    monkeypatch.setattr(module,'GENAI_ENABLED',False)
    h={'X-Lab-Token':TOKEN}
    assert client.post('/photos/not-an-id/analyse',headers=h).status_code==404
    monkeypatch.setattr(module,'GENAI_ENABLED',True)
    assert client.post('/photos/not-an-id/analyse',headers=h).status_code==404
