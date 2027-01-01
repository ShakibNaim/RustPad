use serde::{Deserialize, Serialize};

/// Current ownership ledger schema version.
pub const LEDGER_SCHEMA_VERSION: u32 = 1;

/// Hardcoded Windows 11 Default Apps deep link (never accepts frontend input).
#[cfg(windows)]
const DEFAULT_APPS_URI: &str = "ms-settings:defaultapps?registeredAppUser=Rustpad";

#[derive(Debug, Clone, Copy, Serialize)]
pub struct ExtensionSpec {
    pub ext: &'static str,
    pub progid: &'static str,
    pub label: &'static str,
}

/// Canonical, single-source-of-truth extension & ProgID catalog covering all 25+ formats.
/// Keep synchronized with `src/editor/languages.ts`.
pub const SUPPORTED_EXTENSIONS: &[ExtensionSpec] = &[
    ExtensionSpec { ext: ".txt", progid: "Rustpad.txt", label: "Text Document" },
    ExtensionSpec { ext: ".text", progid: "Rustpad.txt", label: "Text Document" },
    ExtensionSpec { ext: ".md", progid: "Rustpad.md", label: "Markdown Document" },
    ExtensionSpec { ext: ".markdown", progid: "Rustpad.md", label: "Markdown Document" },
    ExtensionSpec { ext: ".mdx", progid: "Rustpad.md", label: "Markdown Document" },
    ExtensionSpec { ext: ".rs", progid: "Rustpad.rs", label: "Rust Source File" },
    ExtensionSpec { ext: ".ts", progid: "Rustpad.ts", label: "TypeScript Source File" },
    ExtensionSpec { ext: ".mts", progid: "Rustpad.ts", label: "TypeScript Source File" },
    ExtensionSpec { ext: ".cts", progid: "Rustpad.ts", label: "TypeScript Source File" },
    ExtensionSpec { ext: ".tsx", progid: "Rustpad.ts", label: "TypeScript Source File" },
    ExtensionSpec { ext: ".js", progid: "Rustpad.js", label: "JavaScript Source File" },
    ExtensionSpec { ext: ".mjs", progid: "Rustpad.js", label: "JavaScript Source File" },
    ExtensionSpec { ext: ".cjs", progid: "Rustpad.js", label: "JavaScript Source File" },
    ExtensionSpec { ext: ".jsx", progid: "Rustpad.js", label: "JavaScript Source File" },
    ExtensionSpec { ext: ".py", progid: "Rustpad.py", label: "Python Source File" },
    ExtensionSpec { ext: ".pyw", progid: "Rustpad.py", label: "Python Source File" },
    ExtensionSpec { ext: ".pyi", progid: "Rustpad.py", label: "Python Source File" },
    ExtensionSpec { ext: ".json", progid: "Rustpad.json", label: "JSON File" },
    ExtensionSpec { ext: ".jsonc", progid: "Rustpad.json", label: "JSON File" },
    ExtensionSpec { ext: ".map", progid: "Rustpad.json", label: "JSON File" },
    ExtensionSpec { ext: ".toml", progid: "Rustpad.toml", label: "TOML File" },
    ExtensionSpec { ext: ".yaml", progid: "Rustpad.yaml", label: "YAML File" },
    ExtensionSpec { ext: ".yml", progid: "Rustpad.yaml", label: "YAML File" },
    ExtensionSpec { ext: ".html", progid: "Rustpad.html", label: "HTML Document" },
    ExtensionSpec { ext: ".htm", progid: "Rustpad.html", label: "HTML Document" },
    ExtensionSpec { ext: ".svelte", progid: "Rustpad.html", label: "HTML Document" },
    ExtensionSpec { ext: ".vue", progid: "Rustpad.html", label: "HTML Document" },
    ExtensionSpec { ext: ".css", progid: "Rustpad.css", label: "Stylesheet" },
    ExtensionSpec { ext: ".scss", progid: "Rustpad.css", label: "Stylesheet" },
    ExtensionSpec { ext: ".sass", progid: "Rustpad.css", label: "Stylesheet" },
    ExtensionSpec { ext: ".less", progid: "Rustpad.css", label: "Stylesheet" },
    ExtensionSpec { ext: ".sql", progid: "Rustpad.sql", label: "SQL Script" },
    ExtensionSpec { ext: ".ddl", progid: "Rustpad.sql", label: "SQL Script" },
    ExtensionSpec { ext: ".dml", progid: "Rustpad.sql", label: "SQL Script" },
    ExtensionSpec { ext: ".c", progid: "Rustpad.c", label: "C Source File" },
    ExtensionSpec { ext: ".h", progid: "Rustpad.c", label: "C Source File" },
    ExtensionSpec { ext: ".cpp", progid: "Rustpad.cpp", label: "C++ Source File" },
    ExtensionSpec { ext: ".cc", progid: "Rustpad.cpp", label: "C++ Source File" },
    ExtensionSpec { ext: ".cxx", progid: "Rustpad.cpp", label: "C++ Source File" },
    ExtensionSpec { ext: ".hpp", progid: "Rustpad.cpp", label: "C++ Source File" },
    ExtensionSpec { ext: ".hh", progid: "Rustpad.cpp", label: "C++ Source File" },
    ExtensionSpec { ext: ".hxx", progid: "Rustpad.cpp", label: "C++ Source File" },
    ExtensionSpec { ext: ".cs", progid: "Rustpad.cs", label: "C# Source File" },
    ExtensionSpec { ext: ".go", progid: "Rustpad.go", label: "Go Source File" },
    ExtensionSpec { ext: ".java", progid: "Rustpad.java", label: "Java Source File" },
    ExtensionSpec { ext: ".sh", progid: "Rustpad.sh", label: "Shell Script" },
    ExtensionSpec { ext: ".bash", progid: "Rustpad.sh", label: "Shell Script" },
    ExtensionSpec { ext: ".zsh", progid: "Rustpad.sh", label: "Shell Script" },
    ExtensionSpec { ext: ".fish", progid: "Rustpad.sh", label: "Shell Script" },
    ExtensionSpec { ext: ".ps1", progid: "Rustpad.ps1", label: "PowerShell Script" },
    ExtensionSpec { ext: ".psm1", progid: "Rustpad.ps1", label: "PowerShell Script" },
    ExtensionSpec { ext: ".psd1", progid: "Rustpad.ps1", label: "PowerShell Script" },
    ExtensionSpec { ext: ".xml", progid: "Rustpad.xml", label: "XML Document" },
    ExtensionSpec { ext: ".svg", progid: "Rustpad.xml", label: "XML Document" },
    ExtensionSpec { ext: ".xaml", progid: "Rustpad.xml", label: "XML Document" },
    ExtensionSpec { ext: ".csproj", progid: "Rustpad.xml", label: "XML Document" },
    ExtensionSpec { ext: ".plist", progid: "Rustpad.xml", label: "XML Document" },
    ExtensionSpec { ext: ".ini", progid: "Rustpad.ini", label: "Configuration File" },
    ExtensionSpec { ext: ".cfg", progid: "Rustpad.ini", label: "Configuration File" },
    ExtensionSpec { ext: ".conf", progid: "Rustpad.ini", label: "Configuration File" },
    ExtensionSpec { ext: ".properties", progid: "Rustpad.ini", label: "Configuration File" },
    ExtensionSpec { ext: ".env", progid: "Rustpad.ini", label: "Configuration File" },
    ExtensionSpec { ext: ".diff", progid: "Rustpad.diff", label: "Diff / Patch File" },
    ExtensionSpec { ext: ".patch", progid: "Rustpad.diff", label: "Diff / Patch File" },
    ExtensionSpec { ext: ".log", progid: "Rustpad.log", label: "Log File" },
    ExtensionSpec { ext: ".out", progid: "Rustpad.log", label: "Log File" },
];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LedgerEntry {
    pub key_path: String,
    pub value_name: String,
    pub prior_exists: bool,
    pub prior_value: Option<String>,
    pub written_value: String,
    pub is_reg_none: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LedgerDocument {
    pub schema_version: u32,
    pub owner_kind: String, // "installer" | "portable"
    pub owner_exe_path: String,
    pub in_progress: bool,
    pub entries: Vec<LedgerEntry>,
}

impl LedgerDocument {
    pub fn is_valid_schema(&self) -> bool {
        self.schema_version == LEDGER_SCHEMA_VERSION
            && (self.owner_kind == "installer" || self.owner_kind == "portable")
    }
}

/// Only restore/remove a registry value when its current on-disk value still matches
/// what Rustpad originally wrote — prevents clobbering changes made by another app.
pub fn should_restore_entry(entry: &LedgerEntry, current_value: Option<&str>, exists_now: bool) -> bool {
    if !exists_now {
        return false;
    }
    if entry.is_reg_none {
        return true;
    }
    match current_value {
        Some(cur) => cur.eq_ignore_ascii_case(&entry.written_value),
        None => false,
    }
}

#[derive(Debug, Serialize)]
pub struct WindowsIntegrationStatusDto {
    pub supported: bool,
    pub edition: String, // "installer" | "portable" | "non-windows"
    pub owner_kind: Option<String>,
    pub owner_exe_path: Option<String>,
    pub owned_by_current_exe: bool,
    pub app_registered: bool,
    pub open_with_registered: bool,
    pub context_menu_registered: bool,
    pub new_text_doc_registered: bool,
    pub explorer_launch_ready: bool,
    pub registered_extensions_count: usize,
    pub supported_extensions: Vec<String>,
    pub ledger_in_progress: bool,
    pub ledger_schema_valid: bool,
    pub auto_updater_enabled: bool,
    pub app_version: String,
}

#[derive(Debug, Serialize)]
pub struct WindowsIntegrationActionResultDto {
    pub ok: bool,
    pub message: String,
    pub status: WindowsIntegrationStatusDto,
}

pub fn detect_edition() -> String {
    #[cfg(windows)]
    {
        if let Ok(exe) = std::env::current_exe() {
            if let Some(dir) = exe.parent() {
                if dir.join("uninstall.exe").exists() || dir.join("unins000.exe").exists() {
                    return "installer".to_string();
                }
            }
        }
        "portable".to_string()
    }
    #[cfg(not(windows))]
    {
        "non-windows".to_string()
    }
}

fn all_extension_names() -> Vec<String> {
    SUPPORTED_EXTENSIONS.iter().map(|s| s.ext.to_string()).collect()
}

#[cfg(windows)]
mod win_impl {
    use super::*;
    use std::process::Command;
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WRITE, RegType};
    use winreg::{RegKey, RegValue};

    const LEDGER_KEY: &str = "Software\\Rustpad\\Ledger";
    const LEDGER_DATA_VAL: &str = "Data";
    const LEDGER_FLAG_VAL: &str = "InProgress";
    const REGISTERED_APPS_KEY: &str = "Software\\RegisteredApplications";
    const CAPABILITIES_KEY: &str = "Software\\Rustpad\\Capabilities";
    const CAP_FILE_ASSOC_KEY: &str = "Software\\Rustpad\\Capabilities\\FileAssociations";
    const APP_REG_KEY: &str = "Software\\Classes\\Applications\\rustpad.exe";
    const APP_PATHS_KEY: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\rustpad.exe";
    const CONTEXT_MENU_KEY: &str = "Software\\Classes\\*\\shell\\Rustpad";
    const TXT_KEY: &str = "Software\\Classes\\.txt";
    const TXT_SHELLNEW_KEY: &str = "Software\\Classes\\.txt\\ShellNew";

    #[link(name = "shell32")]
    extern "system" {
        fn SHChangeNotify(w_event_id: i32, u_flags: u32, dw_item1: *const u8, dw_item2: *const u8);
    }

    fn notify_shell() {
        const SHCNE_ASSOCCHANGED: i32 = 0x0800_0000;
        const SHCNF_FLUSH: u32 = 0x1000;
        unsafe {
            SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_FLUSH, std::ptr::null(), std::ptr::null());
        }
    }

    /// Returns true if `.txt` currently resolves to a live, non-stub ProgID.
    /// On Windows 11 systems where built-in Notepad was uninstalled, `.txt` is
    /// often empty or left pointing at removed `txtfile`/`txtfilelegacy` stubs,
    /// which causes Explorer to hide `New -> Text Document`.
    fn txt_has_live_progid(hkcu: &RegKey) -> bool {
        let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
        let progid = hkcu
            .open_subkey_with_flags(TXT_KEY, KEY_READ)
            .and_then(|k| k.get_value::<String, _>(""))
            .ok()
            .filter(|s| !s.trim().is_empty())
            .or_else(|| {
                hklm.open_subkey_with_flags(TXT_KEY, KEY_READ)
                    .and_then(|k| k.get_value::<String, _>(""))
                    .ok()
                    .filter(|s| !s.trim().is_empty())
            });

        let Some(progid) = progid else {
            return false;
        };
        let lower = progid.to_ascii_lowercase();
        if lower == "txtfile" || lower == "txtfilelegacy" {
            return false;
        }
        if lower == "rustpad.txt" {
            return true;
        }
        let class_key = format!("Software\\Classes\\{progid}");
        hkcu.open_subkey_with_flags(&class_key, KEY_READ).is_ok()
            || hklm.open_subkey_with_flags(&class_key, KEY_READ).is_ok()
    }

    fn current_exe_str() -> Result<String, String> {
        let exe = std::env::current_exe().map_err(|e| format!("Failed to locate executable: {e}"))?;
        let canonical = std::fs::canonicalize(&exe).unwrap_or(exe);
        let s = canonical.to_string_lossy().to_string();
        // Strip extended-length \\?\ prefix for clean Explorer registry paths
        Ok(s.strip_prefix("\\\\?\\").unwrap_or(&s).to_string())
    }

    fn read_ledger() -> (Option<LedgerDocument>, bool, bool) {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let Ok(key) = hkcu.open_subkey_with_flags(LEDGER_KEY, KEY_READ) else {
            return (None, false, true);
        };
        let in_progress = key
            .get_value::<String, _>(LEDGER_FLAG_VAL)
            .map(|v| v == "1")
            .unwrap_or(false);
        let Ok(raw) = key.get_value::<String, _>(LEDGER_DATA_VAL) else {
            return (None, in_progress, true);
        };
        match serde_json::from_str::<LedgerDocument>(&raw) {
            Ok(doc) => {
                let valid = doc.is_valid_schema();
                let busy = in_progress || doc.in_progress;
                (Some(doc), busy, valid)
            }
            Err(_) => (None, in_progress, false),
        }
    }

    fn write_ledger(doc: &LedgerDocument) -> Result<(), String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (key, _) = hkcu
            .create_subkey(LEDGER_KEY)
            .map_err(|e| format!("Failed to open ownership ledger: {e}"))?;
        let flag = if doc.in_progress { "1" } else { "0" };
        key.set_value(LEDGER_FLAG_VAL, &flag)
            .map_err(|e| format!("Failed to write ledger flag: {e}"))?;
        let json = serde_json::to_string(doc)
            .map_err(|e| format!("Failed to serialize ledger: {e}"))?;
        key.set_value(LEDGER_DATA_VAL, &json)
            .map_err(|e| format!("Failed to save ledger: {e}"))?;
        Ok(())
    }

    fn snapshot_str_value(hkcu: &RegKey, key_path: &str, value_name: &str) -> (bool, Option<String>) {
        if let Ok(k) = hkcu.open_subkey_with_flags(key_path, KEY_READ) {
            if let Ok(val) = k.get_value::<String, _>(value_name) {
                return (true, Some(val));
            }
        }
        (false, None)
    }

    fn set_str_tracked(
        hkcu: &RegKey,
        entries: &mut Vec<LedgerEntry>,
        key_path: &str,
        value_name: &str,
        new_value: &str,
    ) -> Result<(), String> {
        let (prior_exists, prior_value) = snapshot_str_value(hkcu, key_path, value_name);
        let (k, _) = hkcu
            .create_subkey(key_path)
            .map_err(|e| format!("Failed to open {key_path}: {e}"))?;
        k.set_value(value_name, &new_value)
            .map_err(|e| format!("Failed to set {key_path}\\{value_name}: {e}"))?;
        // Avoid duplicating an identical ledger record across idempotent repairs
        if !entries
            .iter()
            .any(|e| e.key_path.eq_ignore_ascii_case(key_path) && e.value_name.eq_ignore_ascii_case(value_name))
        {
            entries.push(LedgerEntry {
                key_path: key_path.to_string(),
                value_name: value_name.to_string(),
                prior_exists,
                prior_value,
                written_value: new_value.to_string(),
                is_reg_none: false,
            });
        } else if let Some(existing) = entries
            .iter_mut()
            .find(|e| e.key_path.eq_ignore_ascii_case(key_path) && e.value_name.eq_ignore_ascii_case(value_name))
        {
            existing.written_value = new_value.to_string();
        }
        Ok(())
    }

    fn set_none_tracked(
        hkcu: &RegKey,
        entries: &mut Vec<LedgerEntry>,
        key_path: &str,
        value_name: &str,
    ) -> Result<(), String> {
        let existed = hkcu
            .open_subkey_with_flags(key_path, KEY_READ)
            .and_then(|k| k.get_raw_value(value_name))
            .is_ok();
        let (k, _) = hkcu
            .create_subkey(key_path)
            .map_err(|e| format!("Failed to open {key_path}: {e}"))?;
        let val = RegValue {
            vtype: RegType::REG_NONE,
            bytes: std::borrow::Cow::Borrowed(&[]),
        };
        k.set_raw_value(value_name, &val)
            .map_err(|e| format!("Failed to set {key_path}\\{value_name}: {e}"))?;
        if !entries
            .iter()
            .any(|e| e.key_path.eq_ignore_ascii_case(key_path) && e.value_name.eq_ignore_ascii_case(value_name))
        {
            entries.push(LedgerEntry {
                key_path: key_path.to_string(),
                value_name: value_name.to_string(),
                prior_exists: existed,
                prior_value: None,
                written_value: String::new(),
                is_reg_none: true,
            });
        }
        Ok(())
    }

    pub fn get_status() -> WindowsIntegrationStatusDto {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let edition = detect_edition();
        let exe_path = current_exe_str().unwrap_or_default();
        let (ledger, in_progress, schema_valid) = read_ledger();

        let owner_kind = ledger.as_ref().map(|d| d.owner_kind.clone());
        let owner_exe_path = ledger.as_ref().map(|d| d.owner_exe_path.clone());
        let owned_by_current_exe = ledger
            .as_ref()
            .map(|d| d.owner_exe_path.eq_ignore_ascii_case(&exe_path) && d.owner_kind == edition)
            .unwrap_or(false);

        let app_registered = hkcu
            .open_subkey_with_flags(REGISTERED_APPS_KEY, KEY_READ)
            .and_then(|k| k.get_value::<String, _>("Rustpad"))
            .is_ok()
            && hkcu.open_subkey_with_flags(CAPABILITIES_KEY, KEY_READ).is_ok()
            && hkcu.open_subkey_with_flags(APP_PATHS_KEY, KEY_READ).is_ok();

        let mut registered_count = 0usize;
        if let Ok(supported_key) =
            hkcu.open_subkey_with_flags(&format!("{APP_REG_KEY}\\SupportedTypes"), KEY_READ)
        {
            for spec in SUPPORTED_EXTENSIONS {
                if supported_key.get_raw_value(spec.ext).is_ok() {
                    registered_count += 1;
                }
            }
        }
        let open_with_registered = registered_count == SUPPORTED_EXTENSIONS.len();

        let context_menu_registered = hkcu
            .open_subkey_with_flags(&format!("{CONTEXT_MENU_KEY}\\command"), KEY_READ)
            .and_then(|k| k.get_value::<String, _>(""))
            .map(|cmd| cmd.to_ascii_lowercase().contains("rustpad"))
            .unwrap_or(false);

        let new_text_doc_registered = hkcu
            .open_subkey_with_flags(TXT_SHELLNEW_KEY, KEY_READ)
            .and_then(|k| k.get_value::<String, _>("NullFile"))
            .is_ok()
            && txt_has_live_progid(&hkcu);

        WindowsIntegrationStatusDto {
            supported: true,
            edition,
            owner_kind,
            owner_exe_path,
            owned_by_current_exe,
            app_registered,
            open_with_registered,
            context_menu_registered,
            new_text_doc_registered,
            explorer_launch_ready: true,
            registered_extensions_count: registered_count,
            supported_extensions: all_extension_names(),
            ledger_in_progress: in_progress,
            ledger_schema_valid: schema_valid,
            auto_updater_enabled: false,
            app_version: env!("CARGO_PKG_VERSION").to_string(),
        }
    }

    pub fn repair_with_owner(
        edition: String,
        confirm_portable_override: bool,
    ) -> WindowsIntegrationActionResultDto {
        let exe = match current_exe_str() {
            Ok(p) => p,
            Err(err) => {
                return WindowsIntegrationActionResultDto {
                    ok: false,
                    message: err,
                    status: get_status(),
                }
            }
        };

        let (existing_ledger, _, schema_valid) = read_ledger();
        if let Some(ref doc) = existing_ledger {
            if edition == "portable" && !confirm_portable_override && doc.owner_kind != "portable" {
                return WindowsIntegrationActionResultDto {
                    ok: false,
                    message: "Registration is currently owned by the installed edition. Confirm explicitly to register this portable copy.".to_string(),
                    status: get_status(),
                };
            }
            if edition == "installer" && doc.owner_kind == "portable" {
                return WindowsIntegrationActionResultDto {
                    ok: true,
                    message: "Preserved existing portable-owned Windows integration.".to_string(),
                    status: get_status(),
                };
            }
        }

        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let mut entries = if schema_valid {
            existing_ledger.map(|d| d.entries).unwrap_or_default()
        } else {
            Vec::new()
        };

        let mut ledger = LedgerDocument {
            schema_version: LEDGER_SCHEMA_VERSION,
            owner_kind: edition,
            owner_exe_path: exe.clone(),
            in_progress: true,
            entries: entries.clone(),
        };

        if let Err(err) = write_ledger(&ledger) {
            return WindowsIntegrationActionResultDto {
                ok: false,
                message: err,
                status: get_status(),
            };
        }

        let icon_ref = format!("\"{exe}\",0");
        let open_cmd = format!("\"{exe}\" \"%1\"");

        let apply_res = (|| -> Result<(), String> {
            // 1. Capabilities + RegisteredApplications (Windows 11 Settings -> Default Apps)
            set_str_tracked(&hkcu, &mut entries, CAPABILITIES_KEY, "ApplicationName", "Rustpad")?;
            set_str_tracked(
                &hkcu,
                &mut entries,
                CAPABILITIES_KEY,
                "ApplicationDescription",
                "Lightweight dark-mode Windows 11 Notepad alternative",
            )?;
            set_str_tracked(
                &hkcu,
                &mut entries,
                REGISTERED_APPS_KEY,
                "Rustpad",
                CAPABILITIES_KEY,
            )?;

            // 2. App Paths (enables Win+R -> rustpad)
            set_str_tracked(&hkcu, &mut entries, APP_PATHS_KEY, "", &exe)?;

            // 3. Applications\rustpad.exe + SupportedTypes (populates Windows 11 Open With chooser)
            set_str_tracked(&hkcu, &mut entries, APP_REG_KEY, "FriendlyAppName", "Rustpad")?;
            set_str_tracked(
                &hkcu,
                &mut entries,
                &format!("{APP_REG_KEY}\\DefaultIcon"),
                "",
                &icon_ref,
            )?;
            set_str_tracked(
                &hkcu,
                &mut entries,
                &format!("{APP_REG_KEY}\\shell\\open\\command"),
                "",
                &open_cmd,
            )?;

            // 4. Shared ProgIDs, OpenWithProgids, SupportedTypes, and Capabilities\FileAssociations
            //    Note: NEVER overrides HKCU\Software\Classes\<ext> default (respects UserChoice).
            for spec in SUPPORTED_EXTENSIONS {
                let progid_key = format!("Software\\Classes\\{}", spec.progid);
                set_str_tracked(&hkcu, &mut entries, &progid_key, "", spec.label)?;
                set_str_tracked(
                    &hkcu,
                    &mut entries,
                    &progid_key,
                    "FriendlyTypeName",
                    spec.label,
                )?;
                set_str_tracked(
                    &hkcu,
                    &mut entries,
                    &format!("{progid_key}\\DefaultIcon"),
                    "",
                    &icon_ref,
                )?;
                set_str_tracked(
                    &hkcu,
                    &mut entries,
                    &format!("{progid_key}\\shell\\open\\command"),
                    "",
                    &open_cmd,
                )?;
                set_none_tracked(
                    &hkcu,
                    &mut entries,
                    &format!("Software\\Classes\\{}\\OpenWithProgids", spec.ext),
                    spec.progid,
                )?;
                set_none_tracked(
                    &hkcu,
                    &mut entries,
                    &format!("{APP_REG_KEY}\\SupportedTypes"),
                    spec.ext,
                )?;
                set_str_tracked(
                    &hkcu,
                    &mut entries,
                    CAP_FILE_ASSOC_KEY,
                    spec.ext,
                    spec.progid,
                )?;
            }

            // 5. Classic right-click Explorer entry: "Open with Rustpad"
            set_str_tracked(
                &hkcu,
                &mut entries,
                CONTEXT_MENU_KEY,
                "",
                "Open with Rustpad",
            )?;
            set_str_tracked(&hkcu, &mut entries, CONTEXT_MENU_KEY, "Icon", &icon_ref)?;
            set_str_tracked(
                &hkcu,
                &mut entries,
                &format!("{CONTEXT_MENU_KEY}\\command"),
                "",
                &open_cmd,
            )?;

            // 6. New -> Text Document (restores Explorer entry when Notepad is uninstalled
            //    without overriding any live editor ProgID or UserChoice default)
            set_str_tracked(&hkcu, &mut entries, TXT_KEY, "Content Type", "text/plain")?;
            set_str_tracked(&hkcu, &mut entries, TXT_KEY, "PerceivedType", "text")?;
            if !txt_has_live_progid(&hkcu) {
                set_str_tracked(&hkcu, &mut entries, TXT_KEY, "", "Rustpad.txt")?;
            }
            set_str_tracked(&hkcu, &mut entries, TXT_SHELLNEW_KEY, "NullFile", "")?;
            // Clean up any plain-string ItemName written by early v0.2.0 builds; Windows 11
            // expects ItemName to be an indirect `@dll,-id` resource and otherwise uses the
            // ProgID's FriendlyTypeName / (Default) label ("Text Document").
            if let Ok(shellnew_k) =
                hkcu.open_subkey_with_flags(TXT_SHELLNEW_KEY, KEY_READ | KEY_WRITE)
            {
                if shellnew_k
                    .get_value::<String, _>("ItemName")
                    .map(|v| v.eq_ignore_ascii_case("Text Document"))
                    .unwrap_or(false)
                {
                    let _ = shellnew_k.delete_value("ItemName");
                }
            }
            Ok(())
        })();

        match apply_res {
            Ok(()) => {
                ledger.entries = entries;
                ledger.in_progress = false;
                let _ = write_ledger(&ledger);
                notify_shell();
                WindowsIntegrationActionResultDto {
                    ok: true,
                    message: "Windows 11 integration registered and Explorer refreshed. Select Rustpad in Windows Default Apps to set defaults.".to_string(),
                    status: get_status(),
                }
            }
            Err(err) => {
                ledger.entries = entries;
                let _ = write_ledger(&ledger);
                WindowsIntegrationActionResultDto {
                    ok: false,
                    message: err,
                    status: get_status(),
                }
            }
        }
    }

    pub fn repair(confirm_portable_override: bool) -> WindowsIntegrationActionResultDto {
        repair_with_owner(detect_edition(), confirm_portable_override)
    }

    pub fn remove() -> WindowsIntegrationActionResultDto {
        remove_with_owner(&detect_edition())
    }

    pub fn remove_with_owner(edition: &str) -> WindowsIntegrationActionResultDto {
        let (Some(ledger), _, schema_valid) = read_ledger() else {
            return WindowsIntegrationActionResultDto {
                ok: true,
                message: "No Rustpad ownership ledger found — nothing removed.".to_string(),
                status: get_status(),
            };
        };

        if !schema_valid {
            return WindowsIntegrationActionResultDto {
                ok: false,
                message: "Ownership ledger version is unrecognized; skipped removal to protect existing associations.".to_string(),
                status: get_status(),
            };
        }

        // Strict owner isolation: installer cannot delete portable-owned entries and vice versa
        if ledger.owner_kind != edition {
            return WindowsIntegrationActionResultDto {
                ok: false,
                message: format!(
                    "Skipped removal because current Windows integration is owned by the {} edition.",
                    ledger.owner_kind
                ),
                status: get_status(),
            };
        }

        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let mut skipped = 0usize;

        for entry in ledger.entries.iter().rev() {
            let Ok(k) = hkcu.open_subkey_with_flags(&entry.key_path, KEY_READ | KEY_WRITE) else {
                continue;
            };
            if entry.is_reg_none {
                if !entry.prior_exists && k.get_raw_value(&entry.value_name).is_ok() {
                    let _ = k.delete_value(&entry.value_name);
                }
                continue;
            }
            let current = k.get_value::<String, _>(&entry.value_name).ok();
            if should_restore_entry(entry, current.as_deref(), current.is_some()) {
                if entry.prior_exists {
                    if let Some(ref prev) = entry.prior_value {
                        let _ = k.set_value(&entry.value_name, prev);
                    }
                } else {
                    let _ = k.delete_value(&entry.value_name);
                }
            } else if current.is_some() {
                skipped += 1;
            }
        }

        // Clean up strictly Rustpad-owned empty subtrees (never shared parent keys like .txt)
        let _ = hkcu.delete_subkey_all(CONTEXT_MENU_KEY);
        let _ = hkcu.delete_subkey_all(APP_REG_KEY);
        let _ = hkcu.delete_subkey_all(APP_PATHS_KEY);
        let _ = hkcu.delete_subkey_all(CAPABILITIES_KEY);
        let _ = hkcu.delete_subkey_all(LEDGER_KEY);
        let _ = hkcu.delete_subkey("Software\\Rustpad");
        for spec in SUPPORTED_EXTENSIONS {
            let _ = hkcu.delete_subkey_all(&format!("Software\\Classes\\{}", spec.progid));
        }

        notify_shell();

        let msg = if skipped > 0 {
            format!("Rustpad integration removed. Preserved {skipped} externally modified registry value(s).")
        } else {
            "Rustpad Windows integration removed cleanly without affecting other editors.".to_string()
        };

        WindowsIntegrationActionResultDto {
            ok: true,
            message: msg,
            status: get_status(),
        }
    }

    pub fn open_default_apps() -> Result<(), String> {
        Command::new("explorer.exe")
            .arg(DEFAULT_APPS_URI)
            .spawn()
            .map_err(|e| format!("Could not open Windows Default Apps: {e}"))?;
        Ok(())
    }
}

pub fn get_status() -> WindowsIntegrationStatusDto {
    #[cfg(windows)]
    {
        win_impl::get_status()
    }
    #[cfg(not(windows))]
    {
        WindowsIntegrationStatusDto {
            supported: false,
            edition: "non-windows".to_string(),
            owner_kind: None,
            owner_exe_path: None,
            owned_by_current_exe: false,
            app_registered: false,
            open_with_registered: false,
            context_menu_registered: false,
            new_text_doc_registered: false,
            explorer_launch_ready: true,
            registered_extensions_count: 0,
            supported_extensions: all_extension_names(),
            ledger_in_progress: false,
            ledger_schema_valid: true,
            auto_updater_enabled: false,
            app_version: env!("CARGO_PKG_VERSION").to_string(),
        }
    }
}

pub fn repair(confirm_portable_override: bool) -> WindowsIntegrationActionResultDto {
    #[cfg(windows)]
    {
        win_impl::repair(confirm_portable_override)
    }
    #[cfg(not(windows))]
    {
        let _ = confirm_portable_override;
        WindowsIntegrationActionResultDto {
            ok: false,
            message: "Windows integration is only available on Windows 11.".to_string(),
            status: get_status(),
        }
    }
}

pub fn remove() -> WindowsIntegrationActionResultDto {
    #[cfg(windows)]
    {
        win_impl::remove()
    }
    #[cfg(not(windows))]
    {
        WindowsIntegrationActionResultDto {
            ok: false,
            message: "Windows integration is only available on Windows 11.".to_string(),
            status: get_status(),
        }
    }
}

pub fn repair_as_installer() -> WindowsIntegrationActionResultDto {
    #[cfg(windows)]
    {
        win_impl::repair_with_owner("installer".to_string(), false)
    }
    #[cfg(not(windows))]
    {
        repair(false)
    }
}

pub fn remove_as_installer() -> WindowsIntegrationActionResultDto {
    #[cfg(windows)]
    {
        win_impl::remove_with_owner("installer")
    }
    #[cfg(not(windows))]
    {
        remove()
    }
}

pub fn open_default_apps() -> Result<(), String> {
    #[cfg(windows)]
    {
        win_impl::open_default_apps()
    }
    #[cfg(not(windows))]
    {
        Err("Windows Default Apps is only available on Windows 11.".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn extension_catalog_has_no_duplicates_and_covers_core_formats() {
        let mut seen = HashSet::new();
        for spec in SUPPORTED_EXTENSIONS {
            assert!(spec.ext.starts_with('.'));
            assert!(spec.progid.starts_with("Rustpad."));
            assert!(seen.insert(spec.ext), "Duplicate extension: {}", spec.ext);
        }
        for required in [
            ".txt", ".md", ".log", ".rs", ".ts", ".tsx", ".js", ".py", ".json",
            ".toml", ".yaml", ".yml", ".html", ".css", ".sql", ".c", ".cpp", ".cs",
            ".go", ".java", ".sh", ".ps1", ".xml", ".ini", ".diff",
        ] {
            assert!(seen.contains(required), "Missing extension: {required}");
        }
    }

    #[test]
    fn ledger_schema_validation_and_round_trip() {
        let doc = LedgerDocument {
            schema_version: LEDGER_SCHEMA_VERSION,
            owner_kind: "installer".to_string(),
            owner_exe_path: "C:\\Program Files\\Rustpad\\rustpad.exe".to_string(),
            in_progress: false,
            entries: vec![LedgerEntry {
                key_path: "Software\\Classes\\.txt\\ShellNew".to_string(),
                value_name: "ItemName".to_string(),
                prior_exists: false,
                prior_value: None,
                written_value: "Text Document".to_string(),
                is_reg_none: false,
            }],
        };
        assert!(doc.is_valid_schema());
        let json = serde_json::to_string(&doc).expect("serialize");
        let parsed: LedgerDocument = serde_json::from_str(&json).expect("deserialize");
        assert!(parsed.is_valid_schema());
        assert_eq!(parsed.entries.len(), 1);

        let mut bad = parsed;
        bad.schema_version = 99;
        assert!(!bad.is_valid_schema());
    }

    #[test]
    fn restore_guard_never_clobbers_externally_modified_value() {
        let entry = LedgerEntry {
            key_path: "Software\\Classes\\.txt\\ShellNew".to_string(),
            value_name: "ItemName".to_string(),
            prior_exists: true,
            prior_value: Some("Old Label".to_string()),
            written_value: "Text Document".to_string(),
            is_reg_none: false,
        };
        assert!(should_restore_entry(&entry, Some("Text Document"), true));
        assert!(should_restore_entry(&entry, Some("text document"), true));
        assert!(!should_restore_entry(&entry, Some("Other Editor"), true));
        assert!(!should_restore_entry(&entry, None, false));
    }
}
