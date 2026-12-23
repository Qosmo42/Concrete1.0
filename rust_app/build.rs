fn main() {
    println!("cargo:rerun-if-changed=assets/icon.ico");
    println!("cargo:rerun-if-changed=assets/icon.png");
    println!("cargo:rerun-if-changed=../blender_export.py");
    println!("cargo:rerun-if-changed=../max_import.py");
    println!("cargo:rerun-if-changed=bundled_skills");

    #[cfg(target_os = "windows")]
    {
        let mut res = winres::WindowsResource::new();
        res.set_icon("assets/icon.ico");
        res.set("ProductName", "Blend to Corona Legacy Bridge v2");
        res.set("FileDescription", "Blender -> 3ds Max Corona Legacy v2 (Passport + PBR)");
        if let Err(e) = res.compile() {
            println!("cargo:warning=Could not embed .ico resource: {e}");
        }
    }
}
