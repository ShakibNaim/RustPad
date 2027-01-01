fn main() {
    let config = slint_build::CompilerConfiguration::new()
        .with_style("fluent-dark".into());
    slint_build::compile_with_config("ui/main.slint", config)
        .expect("Failed to compile Slint UI for rustpad-native");

    #[cfg(windows)]
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let icon_path = "../src-tauri/icons/icon.ico";
        println!("cargo:rerun-if-changed={icon_path}");

        let mut res = winresource::WindowsResource::new();
        if std::path::Path::new(icon_path).exists() {
            res.set_icon(icon_path);
        }
        res.set("ProductName", "Rustpad Native");
        res.set(
            "FileDescription",
            "Single-process pure-Rust dark-mode Windows 11 Notepad alternative",
        );
        res.set("LegalCopyright", "Copyright © 2026 Naibur Shakib");
        res.set("OriginalFilename", "rustpad-native.exe");
        res.set("InternalName", "RustpadNative");
        // Version 0.2.1.0 -> packed 0xMMMM_mmmm_PPPP_pppp
        res.set_version_info(winresource::VersionInfo::PRODUCTVERSION, 0x0000_0002_0001_0000);
        res.set_version_info(winresource::VersionInfo::FILEVERSION, 0x0000_0002_0001_0000);
        res.compile()
            .expect("Failed to compile Windows icon/version resources for rustpad-native");
    }
}
