#![windows_subsystem = "windows"]

//! Конвертер PDF <-> DOCX (Rust) — веб-интерфейс на http://localhost:5006
//! Порт Python-версии. Движки конвертации: Microsoft Word (COM через PowerShell)
//! и LibreOffice (headless). Без консольного окна, с автовыключением по heartbeat.

use std::fs;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{exit, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const PORT: u16 = 5006;
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const PAGE: &str = include_str!("index.html");

static LAST_HEARTBEAT: AtomicU64 = AtomicU64::new(0);

fn epoch_secs() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs()
}

fn epoch_millis() -> u128 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis()
}

// ---------- файловые помощники ----------

fn unique_path(path: &Path) -> PathBuf {
    if !path.exists() {
        return path.to_path_buf();
    }
    let stem = path.file_stem().unwrap_or_default().to_string_lossy().to_string();
    let ext = path.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
    let dir = path.parent().unwrap_or(Path::new(".")).to_path_buf();
    for i in 1..1000 {
        let candidate = dir.join(format!("{}_{}{}", stem, i, ext));
        if !candidate.exists() {
            return candidate;
        }
    }
    dir.join(format!("{}_{}{}", stem, epoch_millis(), ext))
}

fn safe_rel(rel: &str) -> Option<String> {
    let rel = rel.replace('\\', "/");
    let rel = rel.trim_start_matches('/');
    let parts: Vec<&str> = rel.split('/').filter(|p| !p.is_empty() && *p != "." && *p != "..").collect();
    if parts.is_empty() {
        return None;
    }
    Some(parts.join("/"))
}

fn file_name(p: &str) -> String {
    p.replace('\\', "/").rsplit('/').next().unwrap_or(p).to_string()
}

fn stem_of(name: &str) -> String {
    match name.rfind('.') {
        Some(i) => name[..i].to_string(),
        None => name.to_string(),
    }
}

fn ext_of(name: &str) -> String {
    match name.rfind('.') {
        Some(i) => name[i..].to_lowercase(),
        None => String::new(),
    }
}

// ---------- поиск движков ----------

fn run_hidden(program: &str, args: &[&str], timeout: Duration) -> (i32, String) {
    let mut cmd = Command::new(program);
    cmd.args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => return (-1, e.to_string()),
    };
    // простой таймаут: ждём в потоке
    let (tx, rx) = std::sync::mpsc::channel();
    thread::spawn(move || {
        let out = child.wait_with_output();
        let _ = tx.send(out);
    });
    match rx.recv_timeout(timeout) {
        Ok(Ok(out)) => {
            let text = String::from_utf8_lossy(&out.stdout).to_string()
                + &String::from_utf8_lossy(&out.stderr);
            (out.status.code().unwrap_or(-1), text)
        }
        Ok(Err(e)) => (-1, e.to_string()),
        Err(_) => (-1, "превышено время ожидания".into()),
    }
}

fn find_word() -> bool {
    let (code, _) = run_hidden(
        "powershell",
        &["-NoProfile", "-Command", "if ([type]::GetTypeFromProgID('Word.Application')) { exit 0 } else { exit 1 }"],
        Duration::from_secs(30),
    );
    code == 0
}

fn find_libreoffice() -> String {
    for base in [
        std::env::var("ProgramFiles").unwrap_or_else(|_| r"C:\Program Files".into()),
        std::env::var("ProgramFiles(x86)").unwrap_or_else(|_| r"C:\Program Files (x86)".into()),
        std::env::var("LOCALAPPDATA").unwrap_or_default(),
    ] {
        if base.is_empty() {
            continue;
        }
        for folder in ["LibreOffice", "LibreOfficePortable"] {
            let p = Path::new(&base).join(folder).join("program").join("soffice.exe");
            if p.is_file() {
                return p.to_string_lossy().to_string();
            }
        }
    }
    // поиск в PATH
    if let Ok(paths) = std::env::var("PATH") {
        for dir in paths.split(';') {
            let p = Path::new(dir).join("soffice.exe");
            if p.is_file() {
                return p.to_string_lossy().to_string();
            }
        }
    }
    String::new()
}

fn engine_status() -> (bool, String) {
    (find_word(), find_libreoffice())
}

// ---------- конвертация ----------

fn word_convert(src: &Path, dst: &Path, fmt: i32) -> Result<(), String> {
    let script = r#"param([string]$src, [string]$dst, [int]$fmt)
$ErrorActionPreference = 'Stop'
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
$word.AutomationSecurity = 3
try {
    $doc = $word.Documents.Open($src, $false, $true)
    $doc.SaveAs2($dst, $fmt)
    $doc.Close($false)
    Write-Output 'OK'
}
finally {
    if ($word) { $word.Quit() }
}
"#;
    let ps1 = std::env::temp_dir().join(format!("pdc_word_{}.ps1", epoch_millis()));
    fs::write(&ps1, script).map_err(|e| e.to_string())?;
    // путь уже абсолютный (внутри temp); canonicalize() дал бы \\?\ префикс, ломающий Word COM
    let (code, out) = run_hidden(
        "powershell",
        &[
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            &ps1.to_string_lossy(),
            "-src",
            &src.to_string_lossy(),
            "-dst",
            &dst.to_string_lossy(),
            "-fmt",
            &fmt.to_string(),
        ],
        Duration::from_secs(600),
    );
    let _ = fs::remove_file(&ps1);
    if code != 0 {
        return Err(format!("ошибка Word (код {}): {}", code, out.trim().chars().take(400).collect::<String>()));
    }
    if !dst.is_file() {
        return Err("Word не создал результат".into());
    }
    Ok(())
}

fn lo_convert(lo: &str, fmt: &str, out_dir: &Path, src: &Path, infilter: &str) -> Result<PathBuf, String> {
    fs::create_dir_all(out_dir).map_err(|e| e.to_string())?;
    let profile = std::env::temp_dir().join(format!("pdc_lo_{}", epoch_millis()));
    let uri = format!("file:///{}", profile.to_string_lossy().replace('\\', "/"));
    let mut args: Vec<String> = vec![
        "--headless".into(),
        "--norestore".into(),
        "--nologo".into(),
        format!("-env:UserInstallation={}", uri),
    ];
    if !infilter.is_empty() {
        args.push(format!("--infilter={}", infilter));
    }
    args.push("--convert-to".into());
    args.push(fmt.into());
    args.push("--outdir".into());
    args.push(out_dir.to_string_lossy().to_string());
    args.push(src.to_string_lossy().to_string());
    let arg_refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();
    let (code, out) = run_hidden(lo, &arg_refs, Duration::from_secs(300));
    let _ = fs::remove_dir_all(&profile);
    if code != 0 {
        return Err(format!("ошибка LibreOffice (код {}): {}", code, out.trim().chars().take(400).collect::<String>()));
    }
    let stem = stem_of(&file_name(&src.to_string_lossy()));
    let dst = out_dir.join(format!("{}.{}", stem, fmt));
    if dst.is_file() {
        Ok(dst)
    } else {
        Err("LibreOffice не создал результат".into())
    }
}

/// Возвращает (путь_к_результату, движок, ошибка)
fn convert_file(src: &Path, out_dir: &Path) -> (Option<PathBuf>, String, String) {
    let name = file_name(&src.to_string_lossy());
    let ext = ext_of(&name);
    let stem = stem_of(&name);
    if ext != ".pdf" && ext != ".docx" {
        return (None, String::new(), format!("неподдерживаемый формат: {} (нужны .pdf или .docx)", ext));
    }
    let (target_ext, fmt) = if ext == ".pdf" { ("docx", 16) } else { ("pdf", 17) };
    let dst = out_dir.join(format!("{}.{}", stem, target_ext));

    if find_word() {
        return match word_convert(src, &dst, fmt) {
            Ok(()) => (Some(dst), "Microsoft Word".into(), String::new()),
            Err(e) => (None, String::new(), format!("Microsoft Word: {}", e)),
        };
    }
    let lo = find_libreoffice();
    if !lo.is_empty() {
        if ext == ".docx" {
            return match lo_convert(&lo, "pdf", out_dir, src, "") {
                Ok(p) => (Some(p), "LibreOffice".into(), String::new()),
                Err(e) => (None, String::new(), format!("LibreOffice: {}", e)),
            };
        }
        // PDF -> DOCX: явно просим импорт в Writer, иначе откроется Draw
        let mut last = String::new();
        for infilter in ["writer_pdf_import:ImportTextIntoFrames=false", "writer_pdf_import"] {
            match lo_convert(&lo, "docx", out_dir, src, infilter) {
                Ok(p) => return (Some(p), "LibreOffice".into(), String::new()),
                Err(e) => last = e,
            }
        }
        return (None, String::new(), format!("LibreOffice: {}", last));
    }
    (
        None,
        String::new(),
        "Нет доступного движка. Установите Microsoft Word или LibreOffice.".into(),
    )
}

// ---------- мини-JSON ----------

fn json_str(body: &str, key: &str) -> Option<String> {
    let pat = format!("\"{}\":\"", key);
    let start = body.find(&pat)? + pat.len();
    let mut out = String::new();
    let mut esc = false;
    for c in body[start..].chars() {
        if esc {
            out.push(match c { 'n' => '\n', 't' => '\t', 'r' => '\r', other => other });
            esc = false;
        } else if c == '\\' {
            esc = true;
        } else if c == '"' {
            return Some(out);
        } else {
            out.push(c);
        }
    }
    None
}

fn json_str_array(body: &str, key: &str) -> Vec<String> {
    let pat = format!("\"{}\":[", key);
    let start = match body.find(&pat) {
        Some(i) => i + pat.len(),
        None => return Vec::new(),
    };
    let rest = &body[start..];
    let end = match rest.find(']') {
        Some(i) => i,
        None => return Vec::new(),
    };
    let inner = &rest[..end];
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut in_str = false;
    let mut esc = false;
    for c in inner.chars() {
        if esc {
            cur.push(match c { 'n' => '\n', 't' => '\t', 'r' => '\r', other => other });
            esc = false;
        } else if c == '\\' && in_str {
            esc = true;
        } else if c == '"' {
            if in_str {
                out.push(std::mem::take(&mut cur));
                in_str = false;
            } else {
                in_str = true;
            }
        } else if in_str {
            cur.push(c);
        }
    }
    out
}

fn json_escape(s: &str) -> String {
    s.replace('\\', "\\\\").replace('"', "\\\"").replace('\n', "\\n").replace('\r', "")
}

// ---------- HTTP ----------

struct Ctx {
    upload_dir: PathBuf,
    results_dir: PathBuf,
}

fn send(stream: &mut std::net::TcpStream, body: &[u8], ctype: &str, extra: &str) {
    let head = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: {}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n{}\r\n",
        ctype, body.len(), extra
    );
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(body);
}

fn send_json(stream: &mut std::net::TcpStream, body: &str) {
    send(stream, body.as_bytes(), "application/json; charset=utf-8", "");
}

fn clear_dir(dir: &Path) {
    if let Ok(entries) = fs::read_dir(dir) {
        for e in entries.flatten() {
            let p = e.path();
            if p.is_dir() {
                let _ = fs::remove_dir_all(&p);
            } else {
                let _ = fs::remove_file(&p);
            }
        }
    }
}

fn read_request(stream: &mut std::net::TcpStream) -> Option<(String, String, Vec<(String, String)>, Vec<u8>)> {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(120)));
    let mut buf = Vec::new();
    let mut chunk = [0u8; 65536];
    // читаем заголовки
    let header_end;
    loop {
        let n = stream.read(&mut chunk).ok()?;
        if n == 0 {
            return None;
        }
        buf.extend_from_slice(&chunk[..n]);
        if let Some(pos) = find_subslice(&buf, b"\r\n\r\n") {
            header_end = pos + 4;
            break;
        }
        if buf.len() > 1 << 20 {
            return None;
        }
    }
    let header_text = String::from_utf8_lossy(&buf[..header_end]).to_string();
    let mut lines = header_text.lines();
    let first = lines.next().unwrap_or("").to_string();
    let mut parts = first.split_whitespace();
    let method = parts.next().unwrap_or("").to_string();
    let path = parts.next().unwrap_or("").to_string();
    let mut headers = Vec::new();
    let mut content_len = 0usize;
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            let k = k.trim().to_lowercase();
            let v = v.trim().to_string();
            if k == "content-length" {
                content_len = v.parse().unwrap_or(0);
            }
            headers.push((k, v));
        }
    }
    let mut body = buf.split_off(header_end);
    while body.len() < content_len {
        let n = match stream.read(&mut chunk) {
            Ok(0) | Err(_) => break,
            Ok(n) => n,
        };
        body.extend_from_slice(&chunk[..n]);
    }
    body.truncate(content_len);
    Some((method, path, headers, body))
}

fn find_subslice(hay: &[u8], needle: &[u8]) -> Option<usize> {
    hay.windows(needle.len()).position(|w| w == needle)
}

fn handle(mut stream: std::net::TcpStream, ctx: &Ctx) {
    let (method, path, headers, body) = match read_request(&mut stream) {
        Some(r) => r,
        None => return,
    };
    let route = path.split('?').next().unwrap_or("/");

    match (method.as_str(), route) {
        ("GET", "/") | ("GET", "/index.html") => {
            LAST_HEARTBEAT.store(epoch_secs(), Ordering::Relaxed);
            send(&mut stream, PAGE.as_bytes(), "text/html; charset=utf-8", "");
        }
        ("GET", "/api/heartbeat") => {
            LAST_HEARTBEAT.store(epoch_secs(), Ordering::Relaxed);
            send_json(&mut stream, "{\"ok\":true}");
        }
        ("GET", "/favicon.ico") => {
            let _ = stream.write_all(b"HTTP/1.1 204 No Content\r\nContent-Length: 0\r\n\r\n");
        }
        ("POST", "/api/status") => {
            let (word, lo) = engine_status();
            send_json(&mut stream, &format!(
                "{{\"libreoffice\":{},\"libreoffice_path\":\"{}\",\"word\":{},\"pdf2docx\":false}}",
                !lo.is_empty(), json_escape(&lo), word
            ));
        }
        ("POST", "/api/upload") => {
            let rel = headers.iter().find(|(k, _)| k == "x-rel-path").map(|(_, v)| v.clone()).unwrap_or_default();
            let rel = url_decode(&rel);
            let safe = match safe_rel(&rel) {
                Some(s) => s,
                None => {
                    send_json(&mut stream, "{\"error\":\"недопустимый путь\"}");
                    return;
                }
            };
            let dest = unique_path(&ctx.upload_dir.join(file_name(&safe)));
            match fs::write(&dest, &body) {
                Ok(()) => send_json(&mut stream, &format!(
                    "{{\"ok\":true,\"path\":\"{}\",\"size\":{}}}",
                    json_escape(&file_name(&dest.to_string_lossy())), body.len()
                )),
                Err(e) => send_json(&mut stream, &format!("{{\"error\":\"{}\"}}", json_escape(&e.to_string()))),
            }
        }
        ("POST", "/api/reset") => {
            clear_dir(&ctx.upload_dir);
            send_json(&mut stream, "{\"ok\":true}");
        }
        ("POST", "/api/convert") => {
            let text = String::from_utf8_lossy(&body).to_string();
            let files = json_str_array(&text, "files");
            clear_dir(&ctx.results_dir);
            let mut entries = Vec::new();
            let mut downloads = Vec::new();
            for (i, rel) in files.iter().enumerate() {
                let mut entry = format!(
                    "{{\"src\":\"{}\",\"status\":\"ok\",\"engine\":\"\",\"error\":\"\"",
                    json_escape(&file_name(rel))
                );
                let src = ctx.upload_dir.join(file_name(rel));
                if !src.is_file() {
                    entry.push_str(",\"status\":\"error\",\"error\":\"файл не найден\"}");
                    entries.push(entry);
                    continue;
                }
                let sub = ctx.results_dir.join(format!("job_{}", i));
                let _ = fs::create_dir_all(&sub);
                let (dst, engine, error) = convert_file(&src, &sub);
                match dst {
                    Some(d) => {
                        let final_path = unique_path(&ctx.results_dir.join(file_name(&d.to_string_lossy())));
                        let _ = fs::rename(&d, &final_path);
                        let key = file_name(&final_path.to_string_lossy());
                        entry.push_str(&format!(",\"out\":\"{}\",\"engine\":\"{}\"", json_escape(&key), json_escape(&engine)));
                        entry.push('}');
                        downloads.push(key);
                    }
                    None => {
                        entry.push_str(&format!(",\"status\":\"error\",\"error\":\"{}\"", json_escape(&error)));
                        entry.push('}');
                    }
                }
                entries.push(entry);
            }
            let dl = downloads.iter().map(|d| format!("\"{}\"", json_escape(d))).collect::<Vec<_>>().join(",");
            send_json(&mut stream, &format!("{{\"files\":[{}],\"downloads\":[{}]}}", entries.join(","), dl));
        }
        ("POST", "/api/download") => {
            let text = String::from_utf8_lossy(&body).to_string();
            let names = json_str_array(&text, "names");
            let mut paths = Vec::new();
            for n in &names {
                let p = ctx.results_dir.join(file_name(n));
                if p.is_file() {
                    paths.push(p);
                }
            }
            if paths.is_empty() {
                send_json(&mut stream, "{\"error\":\"нет файлов для скачивания\"}");
                return;
            }
            if paths.len() == 1 {
                let data = fs::read(&paths[0]).unwrap_or_default();
                let is_pdf = paths[0].to_string_lossy().to_lowercase().ends_with(".pdf");
                let ctype = if is_pdf {
                    "application/pdf"
                } else {
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                };
                let name = file_name(&paths[0].to_string_lossy());
                send(&mut stream, &data, ctype, &format!("Content-Disposition: attachment; filename=\"{}\"\r\n", name));
                return;
            }
            match make_zip(&paths) {
                Ok(data) => send(&mut stream, &data, "application/zip",
                                 "Content-Disposition: attachment; filename=\"converted.zip\"\r\n"),
                Err(e) => send_json(&mut stream, &format!("{{\"error\":\"{}\"}}", json_escape(&e))),
            }
        }
        ("POST", "/api/shutdown") => {
            send_json(&mut stream, "{\"ok\":true}");
            thread::spawn(|| {
                thread::sleep(Duration::from_millis(300));
                exit(0);
            });
        }
        _ => {
            let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n");
        }
    }
}

fn url_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or("");
            if let Ok(v) = u8::from_str_radix(hex, 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn make_zip(paths: &[PathBuf]) -> Result<Vec<u8>, String> {
    let mut buf = std::io::Cursor::new(Vec::new());
    {
        let mut zw = zip::ZipWriter::new(&mut buf);
        let opts = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Stored);
        for p in paths {
            let name = file_name(&p.to_string_lossy());
            zw.start_file(name, opts).map_err(|e| e.to_string())?;
            let data = fs::read(p).map_err(|e| e.to_string())?;
            zw.write_all(&data).map_err(|e| e.to_string())?;
        }
        zw.finish().map_err(|e| e.to_string())?;
    }
    Ok(buf.into_inner())
}

fn main() {
    let base = std::env::temp_dir().join(format!("pdf_docx_conv_{}", epoch_millis()));
    let ctx = Ctx {
        upload_dir: base.join("upload"),
        results_dir: base.join("results"),
    };
    let _ = fs::create_dir_all(&ctx.upload_dir);
    let _ = fs::create_dir_all(&ctx.results_dir);

    let listener = match TcpListener::bind(("127.0.0.1", PORT)) {
        Ok(l) => l,
        Err(_) => exit(1),
    };
    let _ = Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", &format!("http://localhost:{}", PORT)])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn();
    LAST_HEARTBEAT.store(epoch_secs(), Ordering::Relaxed);
    thread::spawn(|| loop {
        thread::sleep(Duration::from_secs(3));
        if epoch_secs().saturating_sub(LAST_HEARTBEAT.load(Ordering::Relaxed)) > 15 {
            exit(0);
        }
    });
    for stream in listener.incoming() {
        if let Ok(s) = stream {
            let upload_dir = ctx.upload_dir.clone();
            let results_dir = ctx.results_dir.clone();
            thread::spawn(move || {
                let c = Ctx { upload_dir, results_dir };
                handle(s, &c);
            });
        }
    }
}
