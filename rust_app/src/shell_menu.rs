use std::path::PathBuf;
use winreg::enums::*;
use winreg::RegKey;

// Separate registry key from v1 so installing v2 never breaks v1!
const KEY_BLEND_FILE: &str = r"Software\Classes\SystemFileAssociations\.blend\shell\Blend2CoronaV2";
const KEY_DIR: &str = r"Software\Classes\Directory\shell\Blend2CoronaV2";
const KEY_DIR_BG: &str = r"Software\Classes\Directory\Background\shell\Blend2CoronaV2";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum MenuStatus {
    InstalledCurrent,
    InstalledOtherPath(String),
    NotInstalled,
}

pub fn current_exe_path() -> Result<PathBuf, String> {
    std::env::current_exe().map_err(|e| format!("Не удалось определить путь к exe: {e}"))
}

pub fn check_status() -> MenuStatus {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let cmd_key_path = format!(r"{KEY_BLEND_FILE}\command");
    let Ok(cmd_key) = hkcu.open_subkey(&cmd_key_path) else {
        return MenuStatus::NotInstalled;
    };
    let Ok(val) = cmd_key.get_value::<String, _>("") else {
        return MenuStatus::NotInstalled;
    };
    if let Ok(cur) = current_exe_path() {
        let expected_prefix = format!("\"{}\"", cur.display());
        if val.to_ascii_lowercase().starts_with(&expected_prefix.to_ascii_lowercase()) {
            return MenuStatus::InstalledCurrent;
        }
    }
    MenuStatus::InstalledOtherPath(val)
}

pub fn install_menu() -> Result<(), String> {
    let exe = current_exe_path()?;
    let exe_str = exe.display().to_string();
    let icon_val = format!("\"{exe_str}\",0");
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);

    for (key_path, title, arg) in [
        (KEY_BLEND_FILE, "Конвертировать в 3ds Max (Corona Legacy v2)", "%1"),
        (KEY_DIR, "Blend → 3ds Max (Corona Legacy v2)...", "%V"),
        (KEY_DIR_BG, "Blend → 3ds Max (Corona Legacy v2)...", "%V"),
    ] {
        let (k, _) = hkcu
            .create_subkey(key_path)
            .map_err(|e| format!("Ошибка реестра ({key_path}): {e}"))?;
        k.set_value("", &title)
            .map_err(|e| format!("Ошибка записи названия: {e}"))?;
        k.set_value("Icon", &icon_val)
            .map_err(|e| format!("Ошибка записи иконки: {e}"))?;
        let (cmd, _) = k
            .create_subkey("command")
            .map_err(|e| format!("Ошибка создания command: {e}"))?;
        cmd.set_value("", &format!("\"{exe_str}\" \"{arg}\""))
            .map_err(|e| format!("Ошибка записи command: {e}"))?;
    }
    Ok(())
}

pub fn uninstall_menu() -> Result<(), String> {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    for key in [KEY_BLEND_FILE, KEY_DIR, KEY_DIR_BG] {
        let _ = hkcu.delete_subkey_all(key);
    }
    Ok(())
}
