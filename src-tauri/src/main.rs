// Prevents additional console window on Windows in release builds
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if let Some(code) = rustpad_lib::handle_installer_cli() {
        std::process::exit(code);
    }
    rustpad_lib::run()
}
