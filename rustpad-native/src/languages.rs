use std::path::Path;
use syntect::parsing::{SyntaxReference, SyntaxSet};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LanguageSpec {
    pub id: &'static str,
    pub label: &'static str,
    pub syntect_ext: &'static str,
    pub default_line_numbers: bool,
    pub extensions: &'static [&'static str],
}

/// Canonical 25-format registry aligned with Rustpad's main language catalog.
pub const LANGUAGES: &[LanguageSpec] = &[
    LanguageSpec { id: "plain_text", label: "Plain Text", syntect_ext: "txt", default_line_numbers: false, extensions: &["txt", "text"] },
    LanguageSpec { id: "markdown", label: "Markdown", syntect_ext: "md", default_line_numbers: true, extensions: &["md", "markdown", "mdx"] },
    LanguageSpec { id: "rust", label: "Rust", syntect_ext: "rs", default_line_numbers: true, extensions: &["rs"] },
    LanguageSpec { id: "typescript", label: "TypeScript", syntect_ext: "js", default_line_numbers: true, extensions: &["ts", "mts", "cts"] },
    LanguageSpec { id: "tsx", label: "TSX", syntect_ext: "js", default_line_numbers: true, extensions: &["tsx"] },
    LanguageSpec { id: "javascript", label: "JavaScript", syntect_ext: "js", default_line_numbers: true, extensions: &["js", "mjs", "cjs"] },
    LanguageSpec { id: "jsx", label: "JSX", syntect_ext: "js", default_line_numbers: true, extensions: &["jsx"] },
    LanguageSpec { id: "python", label: "Python", syntect_ext: "py", default_line_numbers: true, extensions: &["py", "pyw", "pyi"] },
    LanguageSpec { id: "json", label: "JSON", syntect_ext: "json", default_line_numbers: true, extensions: &["json", "jsonc", "map"] },
    LanguageSpec { id: "toml", label: "TOML", syntect_ext: "yaml", default_line_numbers: true, extensions: &["toml"] },
    LanguageSpec { id: "yaml", label: "YAML", syntect_ext: "yaml", default_line_numbers: true, extensions: &["yaml", "yml"] },
    LanguageSpec { id: "html", label: "HTML", syntect_ext: "html", default_line_numbers: true, extensions: &["html", "htm", "svelte", "vue"] },
    LanguageSpec { id: "css", label: "CSS / SCSS", syntect_ext: "css", default_line_numbers: true, extensions: &["css", "scss", "sass", "less"] },
    LanguageSpec { id: "sql", label: "SQL", syntect_ext: "sql", default_line_numbers: true, extensions: &["sql", "ddl", "dml"] },
    LanguageSpec { id: "c", label: "C", syntect_ext: "c", default_line_numbers: true, extensions: &["c", "h"] },
    LanguageSpec { id: "cpp", label: "C++", syntect_ext: "cpp", default_line_numbers: true, extensions: &["cpp", "cc", "cxx", "hpp", "hh", "hxx"] },
    LanguageSpec { id: "csharp", label: "C#", syntect_ext: "cs", default_line_numbers: true, extensions: &["cs"] },
    LanguageSpec { id: "go", label: "Go", syntect_ext: "go", default_line_numbers: true, extensions: &["go"] },
    LanguageSpec { id: "java", label: "Java", syntect_ext: "java", default_line_numbers: true, extensions: &["java"] },
    LanguageSpec { id: "shell", label: "Shell / Bash", syntect_ext: "sh", default_line_numbers: true, extensions: &["sh", "bash", "zsh", "fish"] },
    LanguageSpec { id: "powershell", label: "PowerShell", syntect_ext: "sh", default_line_numbers: true, extensions: &["ps1", "psm1", "psd1"] },
    LanguageSpec { id: "xml", label: "XML / SVG", syntect_ext: "xml", default_line_numbers: true, extensions: &["xml", "svg", "xaml", "csproj", "plist"] },
    LanguageSpec { id: "ini", label: "INI / Config / ENV", syntect_ext: "yaml", default_line_numbers: true, extensions: &["ini", "cfg", "conf", "properties", "env"] },
    LanguageSpec { id: "diff", label: "Diff / Patch", syntect_ext: "diff", default_line_numbers: true, extensions: &["diff", "patch"] },
    LanguageSpec { id: "log", label: "Log File", syntect_ext: "txt", default_line_numbers: false, extensions: &["log", "out"] },
];

pub fn detect_language(path_or_name: &str) -> &'static LanguageSpec {
    let lower_name = Path::new(path_or_name)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(path_or_name)
        .to_ascii_lowercase();

    if lower_name == ".env" || lower_name.starts_with(".env.") {
        return find_language_by_id("ini");
    }

    let ext = Path::new(path_or_name)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    for spec in LANGUAGES {
        if spec.extensions.iter().any(|e| *e == ext) {
            return spec;
        }
    }
    &LANGUAGES[0]
}

pub fn find_language_by_id(id: &str) -> &'static LanguageSpec {
    LANGUAGES
        .iter()
        .find(|s| s.id == id)
        .unwrap_or(&LANGUAGES[0])
}

pub fn next_language(current_id: &str) -> &'static LanguageSpec {
    let idx = LANGUAGES.iter().position(|s| s.id == current_id).unwrap_or(0);
    &LANGUAGES[(idx + 1) % LANGUAGES.len()]
}

pub fn resolve_syntect<'a>(ps: &'a SyntaxSet, spec: &LanguageSpec) -> &'a SyntaxReference {
    if spec.id == "plain_text" || spec.id == "log" {
        return ps.find_syntax_plain_text();
    }
    for ext in spec.extensions {
        if let Some(found) = ps.find_syntax_by_extension(ext) {
            return found;
        }
    }
    ps.find_syntax_by_extension(spec.syntect_ext)
        .unwrap_or_else(|| ps.find_syntax_plain_text())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn covers_25_formats_and_detects_extensions() {
        assert_eq!(LANGUAGES.len(), 25);
        assert_eq!(detect_language("main.rs").id, "rust");
        assert_eq!(detect_language("notes.md").id, "markdown");
        assert_eq!(detect_language(".env.local").id, "ini");
        assert_eq!(detect_language("app.log").default_line_numbers, false);
        assert_eq!(detect_language("app.tsx").default_line_numbers, true);
    }
}
