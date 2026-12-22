#[test]
fn simulated_probe_is_available_only_in_non_release_compilation() {
    assert!(cfg!(debug_assertions));
    assert!(!cfg!(feature = "dev-local") || cfg!(debug_assertions));
}
