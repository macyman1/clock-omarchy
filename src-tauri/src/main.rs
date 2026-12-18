#[tauri::command]
fn frame_sample(sample: String) {
    if cfg!(debug_assertions) && sample.len() < 1024 {
        println!("Frames {sample}");
    }
}

fn main() {
    gtk::glib::set_prgname(Some("omarchy-clock"));
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![frame_sample])
        .run(tauri::generate_context!())
        .expect("Unable to run Clock");
}
