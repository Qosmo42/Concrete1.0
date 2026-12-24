package main

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

//go:embed assets/icon.svg
var appIconSVG []byte

type WebUIHandler struct {
	RootDir    string
	ReadOnly   bool
	ShowHidden bool
	Mode       string
	Protected  map[string]bool
}

type fileItem struct {
	Name    string `json:"name"`
	Path    string `json:"path"`
	IsDir   bool   `json:"isDir"`
	Size    int64  `json:"size"`
	ModTime string `json:"modTime"`
}

func (u *WebUIHandler) resolve(relPath string) (string, string, bool) {
	clean := path.Clean("/" + relPath)
	rel := strings.TrimPrefix(clean, "/")
	abs := filepath.Join(u.RootDir, filepath.FromSlash(rel))

	rootClean := filepath.Clean(u.RootDir)
	absClean := filepath.Clean(abs)
	if absClean != rootClean && !strings.HasPrefix(absClean, rootClean+string(os.PathSeparator)) {
		return "", "", false
	}
	if u.Protected[absClean] {
		return "", "", false
	}
	return rel, absClean, true
}

func (u *WebUIHandler) isHidden(name, absPath string) bool {
	if u.Protected[filepath.Clean(absPath)] {
		return true
	}
	if !u.ShowHidden && strings.HasPrefix(name, ".") {
		return true
	}
	return false
}

func (u *WebUIHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	switch {
	case r.URL.Path == "/_api/icon.svg" || r.URL.Path == "/favicon.ico":
		u.handleIcon(w, r)
	case r.URL.Path == "/_api/info":
		u.handleInfo(w, r)
	case r.URL.Path == "/_api/list":
		u.handleList(w, r)
	case r.URL.Path == "/_api/upload":
		u.handleUpload(w, r)
	case r.URL.Path == "/_api/mkdir":
		u.handleMkdir(w, r)
	case r.URL.Path == "/_api/rename":
		u.handleRename(w, r)
	case r.URL.Path == "/_api/delete":
		u.handleDelete(w, r)
	default:
		u.handleBrowseOrFile(w, r)
	}
}

func (u *WebUIHandler) handleIcon(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "image/svg+xml; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=86400")
	w.WriteHeader(http.StatusOK)
	if r.Method != http.MethodHead {
		_, _ = w.Write(appIconSVG)
	}
}

func (u *WebUIHandler) handleInfo(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"rootName": filepath.Base(u.RootDir),
		"readOnly": u.ReadOnly,
		"mode":     u.Mode,
		"webdav":   u.Mode == "both" || u.Mode == "webdav",
	})
}

func (u *WebUIHandler) handleList(w http.ResponseWriter, r *http.Request) {
	reqPath := r.URL.Query().Get("path")
	rel, absPath, ok := u.resolve(reqPath)
	if !ok {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "forbidden"})
		return
	}
	info, err := os.Stat(absPath)
	if err != nil || !info.IsDir() {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "directory not found"})
		return
	}
	entries, err := os.ReadDir(absPath)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	items := make([]fileItem, 0, len(entries))
	for _, e := range entries {
		childAbs := filepath.Join(absPath, e.Name())
		if u.isHidden(e.Name(), childAbs) {
			continue
		}
		fi, err := e.Info()
		if err != nil {
			continue
		}
		childRel := e.Name()
		if rel != "" {
			childRel = rel + "/" + e.Name()
		}
		items = append(items, fileItem{
			Name:    e.Name(),
			Path:    childRel,
			IsDir:   fi.IsDir(),
			Size:    fi.Size(),
			ModTime: fi.ModTime().Format("2006-01-02 15:04:05"),
		})
	}
	sort.Slice(items, func(i, j int) bool {
		if items[i].IsDir != items[j].IsDir {
			return items[i].IsDir
		}
		return strings.ToLower(items[i].Name) < strings.ToLower(items[j].Name)
	})
	writeJSON(w, http.StatusOK, map[string]any{
		"path":  rel,
		"items": items,
	})
}

func (u *WebUIHandler) handleUpload(w http.ResponseWriter, r *http.Request) {
	if u.ReadOnly {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "read-only mode"})
		return
	}
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}
	mr, err := r.MultipartReader()
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	targetDirRel := r.URL.Query().Get("path")
	_, targetDirAbs, ok := u.resolve(targetDirRel)
	if !ok {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "forbidden"})
		return
	}
	if st, err := os.Stat(targetDirAbs); err != nil || !st.IsDir() {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "target directory not found"})
		return
	}

	uploaded := 0
	for {
		part, err := mr.NextPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
			return
		}
		filename := filepath.Base(part.FileName())
		if filename == "" || filename == "." || filename == "/" {
			_ = part.Close()
			continue
		}
		destAbs := filepath.Join(targetDirAbs, filename)
		if u.Protected[filepath.Clean(destAbs)] {
			_ = part.Close()
			continue
		}
		out, err := os.OpenFile(destAbs, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o644)
		if err != nil {
			_ = part.Close()
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
			return
		}
		_, copyErr := io.Copy(out, part)
		_ = out.Close()
		_ = part.Close()
		if copyErr != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": copyErr.Error()})
			return
		}
		uploaded++
	}
	writeJSON(w, http.StatusOK, map[string]any{"uploaded": uploaded})
}

func (u *WebUIHandler) handleMkdir(w http.ResponseWriter, r *http.Request) {
	if u.ReadOnly {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "read-only mode"})
		return
	}
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}
	var req struct {
		Path string `json:"path"`
		Name string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	name := strings.TrimSpace(req.Name)
	if name == "" || strings.ContainsAny(name, `/\`) || name == "." || name == ".." {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid folder name"})
		return
	}
	_, dirAbs, ok := u.resolve(path.Join(req.Path, name))
	if !ok {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "forbidden"})
		return
	}
	if err := os.Mkdir(dirAbs, 0o755); err != nil {
		writeJSON(w, http.StatusConflict, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"status": "ok"})
}

func (u *WebUIHandler) handleRename(w http.ResponseWriter, r *http.Request) {
	if u.ReadOnly {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "read-only mode"})
		return
	}
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}
	var req struct {
		Path    string `json:"path"`
		NewName string `json:"newName"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	newName := strings.TrimSpace(req.NewName)
	if newName == "" || strings.ContainsAny(newName, `/\`) || newName == "." || newName == ".." {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid name"})
		return
	}
	rel, srcAbs, ok := u.resolve(req.Path)
	if !ok || rel == "" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "forbidden"})
		return
	}
	dstAbs := filepath.Join(filepath.Dir(srcAbs), newName)
	if u.Protected[filepath.Clean(dstAbs)] {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "forbidden"})
		return
	}
	if err := os.Rename(srcAbs, dstAbs); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (u *WebUIHandler) handleDelete(w http.ResponseWriter, r *http.Request) {
	if u.ReadOnly {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "read-only mode"})
		return
	}
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}
	var req struct {
		Path string `json:"path"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	rel, absPath, ok := u.resolve(req.Path)
	if !ok || rel == "" {
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "forbidden"})
		return
	}
	if err := os.RemoveAll(absPath); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (u *WebUIHandler) handleBrowseOrFile(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "Method Not Allowed", http.StatusMethodNotAllowed)
		return
	}
	_, absPath, ok := u.resolve(r.URL.Path)
	if !ok {
		http.NotFound(w, r)
		return
	}
	info, err := os.Stat(absPath)
	if err != nil {
		if os.IsNotExist(err) {
			http.NotFound(w, r)
		} else {
			http.Error(w, err.Error(), http.StatusInternalServerError)
		}
		return
	}
	if info.IsDir() {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusOK)
		if r.Method == http.MethodGet {
			_, _ = w.Write([]byte(webUIHTML))
		}
		return
	}

	f, err := os.Open(absPath)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	defer f.Close()

	if r.URL.Query().Get("download") == "1" {
		w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", info.Name()))
	}
	w.Header().Set("Last-Modified", info.ModTime().UTC().Format(time.RFC1123))
	http.ServeContent(w, r, info.Name(), info.ModTime(), f)
}

func writeJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}

const webUIHTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>QuickShare 文件共享</title>
<link rel="icon" type="image/svg+xml" href="/_api/icon.svg">
<link rel="shortcut icon" href="/favicon.ico">
<style>
  :root {
    --bg: #f6f8fa; --card: #ffffff; --text: #1f2328; --muted: #656d76;
    --border: #d0d7de; --primary: #0969da; --primary-hover: #0550ae;
    --danger: #cf222e; --hover: #f3f4f6; --badge-bg: #ddf4ff; --badge-text: #0969da;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #0d1117; --card: #161b22; --text: #e6edf3; --muted: #8b949e;
      --border: #30363d; --primary: #2f81f7; --primary-hover: #58a6ff;
      --danger: #f85149; --hover: #21262d; --badge-bg: #13233a; --badge-text: #58a6ff;
    }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    background: var(--bg); color: var(--text); line-height: 1.5;
  }
  .container { max-width: 1020px; margin: 0 auto; padding: 24px 16px 48px; }
  header {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 12px; margin-bottom: 18px;
  }
  .brand { display: flex; align-items: center; gap: 10px; }
  .brand-icon { width: 32px; height: 32px; border-radius: 7px; flex-shrink: 0; }
  .brand h1 { margin: 0; font-size: 20px; font-weight: 600; }
  .badge {
    font-size: 12px; padding: 2px 8px; border-radius: 999px;
    background: var(--badge-bg); color: var(--badge-text); font-weight: 500;
  }
  .toolbar {
    display: flex; flex-wrap: wrap; gap: 8px; align-items: center;
  }
  button, .btn {
    border: 1px solid var(--border); background: var(--card); color: var(--text);
    padding: 6px 12px; border-radius: 6px; font-size: 13px; cursor: pointer;
    text-decoration: none; display: inline-flex; align-items: center; gap: 6px;
  }
  button:hover, .btn:hover { background: var(--hover); }
  button.primary { background: var(--primary); color: #fff; border-color: var(--primary); }
  button.primary:hover { background: var(--primary-hover); }
  button.danger { color: var(--danger); }
  .card {
    background: var(--card); border: 1px solid var(--border); border-radius: 10px;
    overflow: hidden; box-shadow: 0 1px 2px rgba(0,0,0,0.04);
  }
  .subbar {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 10px; padding: 12px 16px; border-bottom: 1px solid var(--border);
  }
  .breadcrumbs { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 14px; }
  .breadcrumbs a { color: var(--primary); text-decoration: none; }
  .breadcrumbs a:hover { text-decoration: underline; }
  .search {
    border: 1px solid var(--border); background: var(--bg); color: var(--text);
    padding: 6px 10px; border-radius: 6px; font-size: 13px; width: 220px;
  }
  .table-wrap { width: 100%; overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  th, td { padding: 10px 16px; text-align: left; vertical-align: middle; border-bottom: 1px solid var(--border); }
  th { font-weight: 600; color: var(--muted); font-size: 12px; text-transform: uppercase; user-select: none; cursor: pointer; }
  tr:last-child td { border-bottom: none; }
  tbody tr:hover { background: var(--hover); }
  .name-wrap { display: flex; align-items: center; gap: 8px; word-break: break-all; }
  .name-cell a { color: var(--text); text-decoration: none; font-weight: 500; }
  .name-cell a:hover { color: var(--primary); text-decoration: underline; }
  .size-col { white-space: nowrap; color: var(--muted); width: 100px; }
  .time-col { white-space: nowrap; color: var(--muted); width: 170px; }
  .act-col { white-space: nowrap; text-align: right; width: 1%; }
  .act-col button, .act-col a { padding: 3px 8px; font-size: 12px; margin-left: 4px; }
  .empty { text-align: center; padding: 48px 16px; color: var(--muted); }
  .dropzone-active { outline: 2px dashed var(--primary); outline-offset: -6px; }
  .toast {
    position: fixed; right: 20px; bottom: 20px; background: var(--text); color: var(--bg);
    padding: 10px 16px; border-radius: 8px; font-size: 13px; opacity: 0; pointer-events: none;
    transition: opacity 0.2s; z-index: 999;
  }
  .toast.show { opacity: 0.95; }
  .progress {
    height: 3px; background: var(--primary); width: 0%; transition: width 0.2s;
  }
  @media (max-width: 680px) {
    .time-col { display: none; }
    .search { width: 100%; }
  }
</style>
</head>
<body>
<div class="container">
  <header>
    <div class="brand">
      <img src="/_api/icon.svg" alt="QuickShare" class="brand-icon">
      <h1 id="rootTitle">QuickShare</h1>
      <span class="badge" id="modeBadge">HTTP</span>
    </div>
    <div class="toolbar">
      <button id="copyDavBtn" style="display:none" onclick="copyWebDAV()">复制 WebDAV 地址</button>
      <button id="mkdirBtn" style="display:none" onclick="createFolder()">新建文件夹</button>
      <button id="uploadBtn" class="primary" style="display:none" onclick="document.getElementById('fileInput').click()">上传文件</button>
      <input id="fileInput" type="file" multiple style="display:none" onchange="uploadFiles(this.files)">
    </div>
  </header>

  <div class="card" id="dropzone">
    <div class="progress" id="progressBar"></div>
    <div class="subbar">
      <div class="breadcrumbs" id="breadcrumbs"></div>
      <input class="search" id="searchInput" type="search" placeholder="筛选当前目录..." oninput="render()">
    </div>
    <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th onclick="setSort('name')">名称</th>
          <th class="size-col" onclick="setSort('size')">大小</th>
          <th class="time-col" onclick="setSort('modTime')">修改时间</th>
          <th class="act-col">操作</th>
        </tr>
      </thead>
      <tbody id="fileList">
        <tr><td colspan="4" class="empty">加载中...</td></tr>
      </tbody>
    </table>
    </div>
  </div>
</div>
<div class="toast" id="toast"></div>

<script>
let state = {
  path: decodeURIComponent(location.pathname).replace(/^\/+|\/+$/g, ''),
  items: [],
  readOnly: false,
  webdav: false,
  sortBy: 'name',
  sortAsc: true
};

function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 2500);
}

function formatSize(bytes) {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return (bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1) + ' ' + units[i];
}

function encodePath(p) {
  return '/' + p.split('/').filter(Boolean).map(encodeURIComponent).join('/');
}

async function init() {
  const res = await fetch('/_api/info');
  const info = await res.json();
  state.readOnly = info.readOnly;
  state.webdav = info.webdav;
  document.getElementById('rootTitle').textContent = info.rootName || 'QuickShare';
  document.getElementById('modeBadge').textContent =
    (info.webdav ? 'HTTP + WebDAV' : 'HTTP') + (info.readOnly ? ' · 只读' : '');
  if (info.webdav) document.getElementById('copyDavBtn').style.display = '';
  if (!info.readOnly) {
    document.getElementById('mkdirBtn').style.display = '';
    document.getElementById('uploadBtn').style.display = '';
  }
  await loadDir(state.path, false);
}

async function loadDir(p, push = true) {
  state.path = p.replace(/^\/+|\/+$/g, '');
  if (push) {
    const url = state.path ? encodePath(state.path) + '/' : '/';
    history.pushState({ path: state.path }, '', url);
  }
  const res = await fetch('/_api/list?path=' + encodeURIComponent(state.path));
  if (!res.ok) {
    toast('目录加载失败');
    return;
  }
  const data = await res.json();
  state.items = data.items || [];
  document.getElementById('searchInput').value = '';
  renderBreadcrumbs();
  render();
}

function renderBreadcrumbs() {
  const bc = document.getElementById('breadcrumbs');
  const parts = state.path ? state.path.split('/') : [];
  let html = '<a href="/" onclick="event.preventDefault();loadDir(\'\')">根目录</a>';
  let acc = '';
  for (const part of parts) {
    acc = acc ? acc + '/' + part : part;
    const p = acc;
    html += ' / <a href="' + encodePath(p) + '/" onclick="event.preventDefault();loadDir(\'' + escapeJS(p) + '\')">' + escapeHTML(part) + '</a>';
  }
  bc.innerHTML = html;
}

function setSort(field) {
  if (state.sortBy === field) state.sortAsc = !state.sortAsc;
  else { state.sortBy = field; state.sortAsc = true; }
  render();
}

function render() {
  const q = document.getElementById('searchInput').value.trim().toLowerCase();
  let list = state.items.filter(it => !q || it.name.toLowerCase().includes(q));
  list.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    let cmp = 0;
    if (state.sortBy === 'size') cmp = a.size - b.size;
    else if (state.sortBy === 'modTime') cmp = a.modTime.localeCompare(b.modTime);
    else cmp = a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    return state.sortAsc ? cmp : -cmp;
  });

  const tbody = document.getElementById('fileList');
  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="4" class="empty">' + (q ? '没有匹配的文件' : '当前目录为空（可拖拽文件到此处上传）') + '</td></tr>';
    return;
  }

  let rows = '';
  if (state.path) {
    const parent = state.path.split('/').slice(0, -1).join('/');
    rows += '<tr><td colspan="4" class="name-cell">📁 <a href="#" onclick="event.preventDefault();loadDir(\'' + escapeJS(parent) + '\')">.. (返回上级)</a></td></tr>';
  }

  for (const it of list) {
    const icon = it.isDir ? '📁' : '📄';
    const href = encodePath(it.path) + (it.isDir ? '/' : '');
    const linkAttr = it.isDir
      ? 'href="' + href + '" onclick="event.preventDefault();loadDir(\'' + escapeJS(it.path) + '\')"'
      : 'href="' + href + '" target="_blank"';
    let acts = '';
    if (!it.isDir) {
      acts += '<a class="btn" href="' + href + '?download=1">下载</a>';
    }
    if (!state.readOnly) {
      acts += '<button onclick="renameItem(\'' + escapeJS(it.path) + '\',\'' + escapeJS(it.name) + '\')">重命名</button>';
      acts += '<button class="danger" onclick="deleteItem(\'' + escapeJS(it.path) + '\',\'' + escapeJS(it.name) + '\')">删除</button>';
    }
    rows += '<tr>' +
      '<td class="name-cell"><div class="name-wrap">' + icon + ' <a ' + linkAttr + '>' + escapeHTML(it.name) + '</a></div></td>' +
      '<td class="size-col">' + (it.isDir ? '-' : formatSize(it.size)) + '</td>' +
      '<td class="time-col">' + escapeHTML(it.modTime) + '</td>' +
      '<td class="act-col">' + acts + '</td>' +
      '</tr>';
  }
  tbody.innerHTML = rows;
}

async function uploadFiles(files) {
  if (!files || !files.length || state.readOnly) return;
  const bar = document.getElementById('progressBar');
  const form = new FormData();
  for (const f of files) form.append('file', f);

  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/_api/upload?path=' + encodeURIComponent(state.path));
    xhr.upload.onprogress = e => {
      if (e.lengthComputable) bar.style.width = Math.round((e.loaded / e.total) * 100) + '%';
    };
    xhr.onload = () => {
      bar.style.width = '0%';
      if (xhr.status >= 200 && xhr.status < 300) {
        toast('上传成功 (' + files.length + ' 个文件)');
        resolve();
      } else {
        toast('上传失败: ' + xhr.responseText);
        reject();
      }
    };
    xhr.onerror = () => { bar.style.width = '0%'; toast('网络错误'); reject(); };
    xhr.send(form);
  }).catch(() => {});
  document.getElementById('fileInput').value = '';
  await loadDir(state.path, false);
}

async function createFolder() {
  const name = prompt('请输入新文件夹名称:');
  if (!name) return;
  const res = await fetch('/_api/mkdir', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: state.path, name })
  });
  if (res.ok) { toast('文件夹已创建'); await loadDir(state.path, false); }
  else toast('创建失败');
}

async function renameItem(p, oldName) {
  const newName = prompt('重命名为:', oldName);
  if (!newName || newName === oldName) return;
  const res = await fetch('/_api/rename', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: p, newName })
  });
  if (res.ok) { toast('已重命名'); await loadDir(state.path, false); }
  else toast('重命名失败');
}

async function deleteItem(p, name) {
  if (!confirm('确定要删除 "' + name + '" 吗？此操作不可撤销。')) return;
  const res = await fetch('/_api/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: p })
  });
  if (res.ok) { toast('已删除'); await loadDir(state.path, false); }
  else toast('删除失败');
}

function copyWebDAV() {
  const url = location.origin + '/dav/';
  navigator.clipboard.writeText(url).then(() => toast('已复制 WebDAV 地址: ' + url))
    .catch(() => prompt('WebDAV 地址:', url));
}

function escapeHTML(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function escapeJS(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

// Drag & drop upload
const dz = document.getElementById('dropzone');
dz.addEventListener('dragover', e => { if (!state.readOnly) { e.preventDefault(); dz.classList.add('dropzone-active'); } });
dz.addEventListener('dragleave', () => dz.classList.remove('dropzone-active'));
dz.addEventListener('drop', e => {
  dz.classList.remove('dropzone-active');
  if (!state.readOnly && e.dataTransfer.files.length) {
    e.preventDefault();
    uploadFiles(e.dataTransfer.files);
  }
});

window.addEventListener('popstate', () => {
  const p = decodeURIComponent(location.pathname).replace(/^\/+|\/+$/g, '');
  loadDir(p, false);
});

init();
</script>
</body>
</html>
`
