fn main() {
    let manifest = tauri_build::AppManifest::new().commands(&["engine", "follow", "frame_sample"]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("Clock build configuration");
}
