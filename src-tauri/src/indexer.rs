use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use walkdir::WalkDir;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct IndexedDoc {
    pub path: String,
    pub title: String,
    pub doc_type: String,
    pub category: String,
    pub word_count: usize,
    pub tags: Vec<String>,
    pub mentions: Vec<String>,
    pub wikilinks: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct VaultIndex {
    pub total_files: usize,
    pub total_words: usize,
    pub docs: Vec<IndexedDoc>,
    pub backlinks: HashMap<String, Vec<String>>,
}

fn split_frontmatter(raw: &str) -> (&str, &str) {
    let trimmed = raw.trim_start_matches('\u{feff}');
    if let Some(rest) = trimmed.strip_prefix("---") {
        let rest = rest.strip_prefix("\r\n").or_else(|| rest.strip_prefix('\n')).unwrap_or(rest);
        if let Some(end_idx) = rest.find("\n---") {
            let fm = &rest[..end_idx];
            let after = &rest[end_idx + 4..];
            let body = after.strip_prefix("\r\n").or_else(|| after.strip_prefix('\n')).unwrap_or(after);
            return (fm, body);
        }
    }
    ("", trimmed)
}

fn extract_fm_field(fm: &str, key: &str) -> Option<String> {
    let prefix = format!("{key}:");
    for line in fm.lines() {
        let t = line.trim();
        if let Some(val) = t.strip_prefix(&prefix) {
            return Some(val.trim().trim_matches('"').trim_matches('\'').to_string());
        }
    }
    None
}

fn extract_tags(fm: &str) -> Vec<String> {
    if let Some(raw) = extract_fm_field(fm, "tags") {
        let inner = raw.trim_start_matches('[').trim_end_matches(']');
        return inner
            .split(',')
            .map(|s| s.trim().trim_matches('"').trim_matches('\'').to_string())
            .filter(|s| !s.is_empty())
            .collect();
    }
    Vec::new()
}

fn extract_delimited(text: &str, open: &str, close: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut rest = text;
    while let Some(start) = rest.find(open) {
        let after_open = &rest[start + open.len()..];
        if let Some(end) = after_open.find(close) {
            let raw = &after_open[..end];
            let target = raw.split('|').next().unwrap_or(raw).trim();
            if !target.is_empty() && !target.contains('\n') {
                out.push(target.to_string());
            }
            rest = &after_open[end + close.len()..];
        } else {
            break;
        }
    }
    out
}

pub fn count_words(text: &str) -> usize {
    text.split_whitespace().count()
}

/// Build a fast full-vault markdown index (<50ms on typical novels).
pub fn build_vault_index(vault_root: &Path) -> VaultIndex {
    let canon_root = vault_root
        .canonicalize()
        .unwrap_or_else(|_| vault_root.to_path_buf());
    let mut docs = Vec::new();
    let mut total_words = 0usize;
    let mut backlinks: HashMap<String, Vec<String>> = HashMap::new();

    for entry in WalkDir::new(vault_root)
        .into_iter()
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            name != ".git" && name != "node_modules" && name != "target" && name != "snapshots"
        })
        .flatten()
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("md") {
            continue;
        }
        let raw = match fs::read_to_string(path) {
            Ok(s) => s,
            Err(_) => continue,
        };
        let rel = path
            .strip_prefix(&canon_root)
            .or_else(|_| path.strip_prefix(vault_root))
            .map(|p| p.to_string_lossy().replace('\\', "/"))
            .unwrap_or_default();
        if rel.is_empty() {
            continue;
        }

        let (fm, body) = split_frontmatter(&raw);
        let words = count_words(body);
        if rel.starts_with("manuscript/") {
            total_words += words;
        }

        let fallback_title = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("Untitled")
            .to_string();
        let title = extract_fm_field(fm, "title")
            .or_else(|| extract_fm_field(fm, "name"))
            .unwrap_or(fallback_title);
        let doc_type = extract_fm_field(fm, "type").unwrap_or_else(|| {
            if rel.starts_with("manuscript/") {
                "scene".to_string()
            } else if rel.starts_with("bible/") {
                "lore".to_string()
            } else {
                "note".to_string()
            }
        });
        let category = rel.split('/').nth(1).unwrap_or("").to_string();
        let tags = extract_tags(fm);
        let mentions = extract_delimited(body, "{@", "}");
        let wikilinks = extract_delimited(body, "[[", "]]");

        for m in &mentions {
            backlinks.entry(m.clone()).or_default().push(rel.clone());
        }
        for w in &wikilinks {
            backlinks.entry(w.clone()).or_default().push(rel.clone());
        }

        docs.push(IndexedDoc {
            path: rel,
            title,
            doc_type,
            category,
            word_count: words,
            tags,
            mentions,
            wikilinks,
        });
    }

    VaultIndex {
        total_files: docs.len(),
        total_words,
        docs,
        backlinks,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_links_mentions_and_words() {
        let root = std::env::temp_dir().join(format!("cinnabar_idx_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("manuscript/vol-01")).unwrap();
        fs::write(
            root.join("manuscript/vol-01/sc-01.md"),
            "---\ntitle: \"Rain on Jade\"\ntype: scene\ntags: [action, opening]\n---\nWei Lin met [[Master Shen|Shen]] at {@bible/locations/jade-mountain.md}.",
        )
        .unwrap();

        let idx = build_vault_index(&root);
        assert_eq!(idx.total_files, 1);
        assert_eq!(idx.docs[0].title, "Rain on Jade");
        assert_eq!(idx.docs[0].wikilinks, vec!["Master Shen"]);
        assert_eq!(idx.docs[0].mentions, vec!["bible/locations/jade-mountain.md"]);
        assert_eq!(idx.docs[0].tags, vec!["action", "opening"]);
        assert!(idx.total_words >= 5);

        let _ = fs::remove_dir_all(&root);
    }
}
