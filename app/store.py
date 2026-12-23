"""SQLite transactions, workspace isolation, content deduplication."""
from contextlib import contextmanager
from pathlib import Path
import sqlite3, uuid, hashlib, time, json

def content_hash(name,raw):
    # Identical bytes encoded as different document types may have different extraction semantics.
    return hashlib.sha256(Path(name).suffix.lower().encode()+b"\0"+raw).hexdigest()

class Store:
    def __init__(self,path):
        self.path=Path(path); self.path.parent.mkdir(parents=True,exist_ok=True)
        with self.connect() as c:
            c.executescript("""
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS documents(
              id TEXT PRIMARY KEY, workspace TEXT NOT NULL, name TEXT NOT NULL,
              sha TEXT NOT NULL, size INTEGER NOT NULL, chunks INTEGER NOT NULL,
              embed_id TEXT NOT NULL, dim INTEGER NOT NULL, created REAL NOT NULL,
              ingest_ms INTEGER NOT NULL, UNIQUE(workspace,sha));
            CREATE TABLE IF NOT EXISTS chunks(
              id TEXT PRIMARY KEY, doc_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
              seq INTEGER NOT NULL, location TEXT NOT NULL, text TEXT NOT NULL, vector TEXT NOT NULL);
            CREATE INDEX IF NOT EXISTS chunks_doc ON chunks(doc_id);
            CREATE INDEX IF NOT EXISTS docs_workspace ON documents(workspace);
            CREATE TABLE IF NOT EXISTS messages(workspace TEXT NOT NULL, question TEXT NOT NULL, created REAL NOT NULL);
            CREATE INDEX IF NOT EXISTS messages_workspace ON messages(workspace,created DESC);
            """)
    @contextmanager
    def connect(self):
        c=sqlite3.connect(self.path,timeout=15); c.row_factory=sqlite3.Row
        c.execute("PRAGMA foreign_keys=ON")
        try:
            with c: yield c
        finally: c.close()
    @staticmethod
    def public(r):
        d=dict(r)
        return {k:d[k] for k in ("id","name","size","chunks","created","ingest_ms","embed_id")}
    def list(self,ws):
        with self.connect() as c:
            return [self.public(r) for r in c.execute("SELECT * FROM documents WHERE workspace=? ORDER BY created DESC",(ws,))]
    def duplicate(self,ws,sha):
        with self.connect() as c:
            r=c.execute("SELECT * FROM documents WHERE workspace=? AND sha=?",(ws,sha)).fetchone()
            return self.public(r) if r else None
    def save(self,ws,name,raw,sections,vectors,embed_id,started):
        sha=content_hash(name,raw); ident=str(uuid.uuid4()); rows=[]
        with self.connect() as c:
            c.execute("BEGIN IMMEDIATE")
            dup=c.execute("SELECT * FROM documents WHERE workspace=? AND sha=?",(ws,sha)).fetchone()
            if dup: return self.public(dup),[],True
            counts=c.execute("SELECT COUNT(*),COALESCE(SUM(chunks),0),COALESCE(SUM(size),0) FROM documents WHERE workspace=?",(ws,)).fetchone()
            if counts[0]>=30 or counts[1]+len(sections)>4000 or counts[2]+len(raw)>100*1024*1024: raise ValueError("Workspace limit: 30 documents, 4,000 chunks or 100 MB.")
            elapsed=int((time.perf_counter()-started)*1000)
            c.execute("INSERT INTO documents VALUES (?,?,?,?,?,?,?,?,?,?)",(ident,ws,name,sha,len(raw),len(sections),embed_id,len(vectors[0]),time.time(),elapsed))
            for i,(sec,vec) in enumerate(zip(sections,vectors,strict=True)):
                r={"id":str(uuid.uuid4()),"document_id":ident,"name":name,"location":sec.location,"text":sec.text,"vector":vec,"seq":i,"embed_id":embed_id}
                c.execute("INSERT INTO chunks VALUES(?,?,?,?,?,?)",(r["id"],ident,i,sec.location,sec.text,json.dumps(vec,separators=(",",":"))))
                rows.append(r)
            doc=self.public(c.execute("SELECT * FROM documents WHERE id=?",(ident,)).fetchone())
        return doc,rows,False
    def rows(self,ws,ids=None,embed_id=None):
        q="SELECT c.*,d.id AS document_id,d.name,d.embed_id FROM chunks c JOIN documents d ON d.id=c.doc_id WHERE d.workspace=?"; args=[ws]
        if ids is not None:
            if not ids: return []
            q+=" AND d.id IN ("+",".join("?" for _ in ids)+")"; args.extend(ids)
        if embed_id: q+=" AND d.embed_id=?"; args.append(embed_id)
        q+=" ORDER BY d.created,c.seq"
        with self.connect() as c:
            return [{**dict(r),"vector":json.loads(r["vector"])} for r in c.execute(q,args)]
    def get(self,ws,doc):
        with self.connect() as c:
            r=c.execute("SELECT * FROM documents WHERE workspace=? AND id=?",(ws,doc)).fetchone()
            return dict(r) if r else None
    def delete(self,ws,doc):
        with self.connect() as c:
            return c.execute("DELETE FROM documents WHERE workspace=? AND id=?",(ws,doc)).rowcount>0
    def previous(self,ws):
        with self.connect() as c:
            r=c.execute("SELECT question FROM messages WHERE workspace=? ORDER BY created DESC LIMIT 1",(ws,)).fetchone()
            return r["question"] if r else ""
    def remember(self,ws,question):
        with self.connect() as c:
            c.execute("INSERT INTO messages VALUES(?,?,?)",(ws,question,time.time()))
            c.execute("DELETE FROM messages WHERE workspace=? AND rowid NOT IN (SELECT rowid FROM messages WHERE workspace=? ORDER BY created DESC LIMIT 8)",(ws,ws))
    def clear_chat(self,ws):
        with self.connect() as c: c.execute("DELETE FROM messages WHERE workspace=?",(ws,))
