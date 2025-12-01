// sample.rs - Supported file types configuration demo.
//
// This Rust program defines some example supported file types grouped by
// category (image / video / audio / document / code) and provides a helper
// function to guess the category by extension.
//
// You can adjust the categories and extensions to match your own project.

use std::io::{self, Write};

#[derive(Debug)]
struct FileCategory {
    key: &'static str,
    label: &'static str,
    extensions: &'static [&'static str],
}

static CATEGORIES: &[FileCategory] = &[
    FileCategory {
        key: "image",
        label: "图片 (Image)",
        extensions: &[
            "jpg", "jpeg", "png", "gif", "webp", "svg",
            "bmp", "ico", "avif", "tiff", "heic", "heif",
        ],
    },
    FileCategory {
        key: "video",
        label: "视频 (Video)",
        extensions: &[
            "mp4", "webm", "ogg", "mov", "avi",
            "mkv", "flv", "wmv", "m4v", "3gp",
        ],
    },
    FileCategory {
        key: "audio",
        label: "音频 (Audio)",
        extensions: &[
            "mp3", "wav", "flac", "aac", "m4a",
            "wma", "opus", "aiff",
        ],
    },
    FileCategory {
        key: "document",
        label: "文档 (Document)",
        extensions: &[
            "pdf", "txt", "md", "doc", "docx",
            "xls", "xlsx", "ppt", "pptx", "csv",
        ],
    },
    FileCategory {
        key: "code",
        label: "代码 / 配置 (Code / Config)",
        extensions: &[
            "js", "ts", "jsx", "tsx", "css", "scss", "html",
            "json", "yaml", "yml", "py", "java", "go", "c",
            "cpp", "php",
        ],
    },
];

/// Guess the file category by extension.
///
/// `ext` can include a leading dot (e.g. ".png") or just "png".
fn guess_category(ext: &str) -> Option<&'static FileCategory> {
    if ext.trim().is_empty() {
        return None;
    }

    // Basic ASCII-only normalization is enough for these extensions.
    let normalized = ext.trim()
        .trim_start_matches('.')
        .to_ascii_lowercase();

    for cat in CATEGORIES {
        if cat.extensions.iter().any(|&e| e == normalized) {
            return Some(cat);
        }
    }
    None
}

fn main() {
    println!("Supported categories and extensions:\n");
    for cat in CATEGORIES {
        let joined = cat.extensions.join(", ");
        println!("- {} [{}]: {}", cat.label, cat.key, joined);
    }

    println!("\nTry guessing a category (e.g. 'png', '.mp4', 'docx'):");
    print!(">> ");
    let _ = io::stdout().flush();

    let mut input = String::new();
    if io::stdin().read_line(&mut input).is_err() {
        return;
    }
    let input = input.trim();
    if input.is_empty() {
        return;
    }

    match guess_category(input) {
        Some(cat) => {
            println!(
                "Extension '{}' belongs to: {} ({})",
                input, cat.label, cat.key
            );
        }
        None => {
            println!(
                "Extension '{}' is not in the demo list.",
                input
            );
        }
    }
}
