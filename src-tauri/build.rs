fn main() {
    let release_metadata: serde_json::Value =
        serde_json::from_str(include_str!("../release/version.json"))
            .expect("release/version.json must be valid JSON");
    let app_version = release_metadata["app_version"]
        .as_str()
        .expect("release app_version is required");
    let build_number = release_metadata["build_number"]
        .as_str()
        .expect("release build_number is required");
    if app_version != env!("CARGO_PKG_VERSION") {
        panic!("Cargo package version must match release/version.json");
    }
    println!("cargo:rustc-env=KNOWLEDGE_RELEASE_BUILD_NUMBER={build_number}");
    println!("cargo:rerun-if-changed=../release/version.json");
    let release = std::env::var("PROFILE").as_deref() == Ok("release");
    if release && std::env::var_os("CARGO_FEATURE_DEV_LOCAL").is_some() {
        panic!("formal release must not include the dev-local feature");
    }
    for name in [
        "KNOWLEDGE_USB_PUBLIC_KEY_B64",
        "KNOWLEDGE_APP_MANIFEST_PUBLIC_KEY_B64",
        "KNOWLEDGE_BUILD_SHA",
    ] {
        if release && std::env::var_os(name).is_none() {
            panic!("formal release requires {name}");
        }
        println!("cargo:rerun-if-env-changed={name}");
    }
    if release && std::env::var("KNOWLEDGE_BUILD_SHA").as_deref() != Ok(build_number) {
        panic!("formal release build number must match release/version.json");
    }
    tauri_build::build()
}
