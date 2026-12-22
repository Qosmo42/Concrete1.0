import { resolveActor } from './_gallery-auth.js';

const NOTE_AUTHORS = ['Chloe', 'Alex', 'dev'];

async function getNotes(env) {
  const repo = env.GITHUB_REPO;
  const token = env.GITHUB_TOKEN;
  const branch = env.GITHUB_BRANCH || 'main';
  if (!repo) return { notes: [], sha: null };

  const headers = {
    'Accept': 'application/vnd.github.v3+json',
    'User-Agent': 'cf-pages-notes'
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`https://api.github.com/repos/${repo}/contents/data/notes.json?ref=${branch}`, { headers });
  if (res.status === 404) return { notes: [], sha: null };
  const json = await res.json();
  try {
    const content = atob((json.content || '').replace(/\n/g, ''));
    const data = JSON.parse(decodeURIComponent(escape(content)) || '{"notes":[]}');
    return { notes: data.notes || [], sha: json.sha };
  } catch {
    const content = atob((json.content || '').replace(/\n/g, ''));
    const data = JSON.parse(content || '{"notes":[]}');
    return { notes: data.notes || [], sha: json.sha };
  }
}

async function saveNotes(env, notes, sha, message) {
  const repo = env.GITHUB_REPO;
  const token = env.GITHUB_TOKEN;
  const branch = env.GITHUB_BRANCH || 'main';
  if (!repo || !token) throw new Error('Missing GITHUB_REPO or GITHUB_TOKEN');

  const headers = {
    'Authorization': `Bearer ${token}`,
    'Accept': 'application/vnd.github.v3+json',
    'User-Agent': 'cf-pages-notes'
  };

  let currentSha = sha;
  if (!currentSha) {
    const getRes = await fetch(`https://api.github.com/repos/${repo}/contents/data/notes.json?ref=${branch}`, { headers });
    if (getRes.status === 200) {
      const getJson = await getRes.json();
      currentSha = getJson.sha;
    }
  }

  const updatedContent = JSON.stringify({ notes }, null, 2);
  const content = btoa(unescape(encodeURIComponent(updatedContent)));

  const body = {
    message: message || 'Update notes',
    content: content,
    branch: branch
  };
  if (currentSha) body.sha = currentSha;

  const res = await fetch(`https://api.github.com/repos/${repo}/contents/data/notes.json`, {
    method: 'PUT',
    headers,
    body: JSON.stringify(body)
  });

  const json = await res.json();
  if (!res.ok) throw new Error(json.message || 'GitHub API error');
  return json.content.sha;
}

export async function onRequestGet(context) {
  try {
    const { env } = context;
    const result = await getNotes(env);
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'content-type': 'application/json', 'cache-control': 'public, s-maxage=60, stale-while-revalidate=30' }
    });
  } catch (e) {
    return new Response(JSON.stringify({ notes: [], error: e.message }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    });
  }
}

function isUnknownAuthor(note) {
  return !note.author || note.author === 'Unknown';
}

function findNoteIndex(notes, id, note) {
  if (id) {
    const byId = notes.findIndex(n => n.id === id);
    if (byId !== -1) return byId;
  }
  // Older notes may not have an id, so match on their contents instead.
  if (note) {
    return notes.findIndex(n =>
      n.title === note.title &&
      n.body === note.body &&
      n.date === note.date &&
      (n.author || '') === (note.author || '')
    );
  }
  return -1;
}

export async function onRequestPost(context) {
  try {
    const { request, env } = context;
    const body = await request.json();
    
    if (body.action === 'delete') {
      const { id, sha, currentUser, note } = body;
      const { notes, sha: currentSha } = await getNotes(env);
      const index = findNoteIndex(notes, id, note);
      if (index === -1) {
        return new Response(JSON.stringify({ error: 'Note not found' }), {
          status: 404,
          headers: { 'content-type': 'application/json' }
        });
      }

      const target = notes[index];
      const actor = await resolveActor(request, env, currentUser);
      // The test login may only delete its own notes — never Alex's
      // or Chloe's, and never one without a saved author either.
      if (actor === 'dev' && target.author !== 'dev') {
        return new Response(JSON.stringify({ error: 'The test login can only delete its own notes' }), {
          status: 403,
          headers: { 'content-type': 'application/json' }
        });
      }
      if (target.locked) {
        return new Response(JSON.stringify({ error: 'This note is protected and cannot be deleted' }), {
          status: 403,
          headers: { 'content-type': 'application/json' }
        });
      }
      if (!isUnknownAuthor(target) && target.author !== actor) {
        return new Response(JSON.stringify({ error: 'We can only delete notes we wrote or notes without a saved author' }), {
          status: 403,
          headers: { 'content-type': 'application/json' }
        });
      }

      notes.splice(index, 1);
      const newSha = await saveNotes(env, notes, sha || currentSha, `Delete note ${id || target.title || 'Untitled'}`);
      return new Response(JSON.stringify({ ok: true, sha: newSha }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    }

    if (body.action === 'edit') {
      const { id, sha, currentUser, note: changes } = body;
      if (!id) {
        return new Response(JSON.stringify({ error: 'This note cannot be edited' }), {
          status: 400,
          headers: { 'content-type': 'application/json' }
        });
      }

      const { notes, sha: currentSha } = await getNotes(env);
      const target = notes.find(entry => entry.id === id);
      if (!target) {
        return new Response(JSON.stringify({ error: 'Note not found' }), {
          status: 404,
          headers: { 'content-type': 'application/json' }
        });
      }

      const actor = await resolveActor(request, env, currentUser);
      if (actor === 'dev' && target.author !== 'dev') {
        return new Response(JSON.stringify({ error: 'The test login can only edit its own notes' }), {
          status: 403,
          headers: { 'content-type': 'application/json' }
        });
      }

      if (!isUnknownAuthor(target) && target.author !== actor) {
        return new Response(JSON.stringify({ error: 'We can only edit notes we wrote or notes without a saved author' }), {
          status: 403,
          headers: { 'content-type': 'application/json' }
        });
      }

      const newBody = typeof changes?.body === 'string' ? changes.body.trim() : '';
      if (!newBody) {
        return new Response(JSON.stringify({ error: 'Note body is required' }), {
          status: 400,
          headers: { 'content-type': 'application/json' }
        });
      }

      target.title = typeof changes?.title === 'string' ? changes.title.trim() : (target.title || '');
      target.body = newBody;
      // Day-first Australian dates in Perth time. Cloudflare's servers
      // default to the US locale and UTC, so a bare toLocaleString()
      // stamped edits "10/31/2026" (month first) — pin en-AU.
      target.editedAt = new Date().toLocaleString('en-AU', { timeZone: 'Australia/Perth' });

      const newSha = await saveNotes(env, notes, sha || currentSha, `Edit note ${id}`);
      return new Response(JSON.stringify({ ok: true, sha: newSha, note: target }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    }

    if (body.action === 'lock' || body.action === 'unlock') {
      const { id, sha, currentUser } = body;
      if (!id) {
        return new Response(JSON.stringify({ error: 'This note cannot be protected' }), {
          status: 400,
          headers: { 'content-type': 'application/json' }
        });
      }

      const { notes, sha: currentSha } = await getNotes(env);
      const target = notes.find(entry => entry.id === id);
      if (!target) {
        return new Response(JSON.stringify({ error: 'Note not found' }), {
          status: 404,
          headers: { 'content-type': 'application/json' }
        });
      }

      const actor = await resolveActor(request, env, currentUser);
      // The test login may only protect or unprotect its own notes.
      if (actor === 'dev' && target.author !== 'dev') {
        return new Response(JSON.stringify({ error: 'The test login can only protect its own notes' }), {
          status: 403,
          headers: { 'content-type': 'application/json' }
        });
      }

      if (body.action === 'lock') {
        if (!isUnknownAuthor(target) && target.author === actor) {
          return new Response(JSON.stringify({ error: 'Only the other person can protect this note' }), {
            status: 403,
            headers: { 'content-type': 'application/json' }
          });
        }
        if (target.locked) {
          return new Response(JSON.stringify({ error: 'This note is already protected' }), {
            status: 409,
            headers: { 'content-type': 'application/json' }
          });
        }

        target.locked = true;
        target.lockedBy = actor || 'Unknown';
        // Day-first Australian dates in Perth time — see the edit stamp above.
        target.lockedAt = new Date().toLocaleString('en-AU', { timeZone: 'Australia/Perth' });
      } else {
        if (!target.locked) {
          return new Response(JSON.stringify({ error: 'This note is not protected' }), {
            status: 409,
            headers: { 'content-type': 'application/json' }
          });
        }
        if (target.lockedBy !== actor) {
          return new Response(JSON.stringify({ error: 'Only the person who protected this note can unlock it' }), {
            status: 403,
            headers: { 'content-type': 'application/json' }
          });
        }

        delete target.locked;
        delete target.lockedBy;
        delete target.lockedAt;
      }

      const newSha = await saveNotes(
        env,
        notes,
        sha || currentSha,
        `${body.action === 'lock' ? 'Protect' : 'Unprotect'} note ${id}`
      );
      return new Response(JSON.stringify({ ok: true, sha: newSha, note: target }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    }
    
    const { note, sha } = body;
    if (!note || typeof note !== 'object' || typeof note.body !== 'string' || !note.body.trim()) {
      return new Response(JSON.stringify({ error: 'Note body is required' }), {
        status: 400,
        headers: { 'content-type': 'application/json' }
      });
    }
    const author = await resolveActor(request, env, note.author);
    if (!NOTE_AUTHORS.includes(author)) {
      return new Response(JSON.stringify({ error: 'Note author must be Chloe, Alex or dev' }), {
        status: 400,
        headers: { 'content-type': 'application/json' }
      });
    }
    const newNote = { ...note, author };
    const { notes, sha: currentSha } = await getNotes(env);
    notes.push(newNote);
    const newSha = await saveNotes(env, notes, sha || currentSha, `Add note: ${newNote.title || 'Untitled'} by ${author}`);
    return new Response(JSON.stringify({ ok: true, sha: newSha }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500,
      headers: { 'content-type': 'application/json' }
    });
  }
}
