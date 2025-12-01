// sample.swift - Supported file types configuration demo.
//
// This Swift file defines some example supported file types grouped by
// category (image / video / audio / document / code) and provides a helper
// function to guess the category by extension.
//
// You can drop this into a Swift project (or run as a script with `swift sample.swift`)
// and adjust the categories/extensions to match your needs.

import Foundation

/// Represents a file category key.
enum CategoryKey: String, CaseIterable {
    case image
    case video
    case audio
    case document
    case code
}

/// Represents a file category with a key, label and list of extensions.
struct FileCategory {
    let key: CategoryKey
    let label: String
    let extensions: [String]
}

/// Demo configuration of supported file types.
let supportedFileTypes: [CategoryKey: FileCategory] = [
    .image: FileCategory(
        key: .image,
        label: "图片 (Image)",
        extensions: [
            "jpg", "jpeg", "png", "gif", "webp", "svg",
            "bmp", "ico", "avif", "tiff", "heic", "heif",
        ]
    ),
    .video: FileCategory(
        key: .video,
        label: "视频 (Video)",
        extensions: [
            "mp4", "webm", "ogg", "mov", "avi",
            "mkv", "flv", "wmv", "m4v", "3gp",
        ]
    ),
    .audio: FileCategory(
        key: .audio,
        label: "音频 (Audio)",
        extensions: [
            "mp3", "wav", "flac", "aac", "m4a",
            "wma", "opus", "aiff",
        ]
    ),
    .document: FileCategory(
        key: .document,
        label: "文档 (Document)",
        extensions: [
            "pdf", "txt", "md", "doc", "docx",
            "xls", "xlsx", "ppt", "pptx", "csv",
        ]
    ),
    .code: FileCategory(
        key: .code,
        label: "代码 / 配置 (Code / Config)",
        extensions: [
            "js", "ts", "jsx", "tsx", "css", "scss", "html",
            "json", "yaml", "yml", "py", "java", "go", "c",
            "cpp", "php",
        ]
    ),
]

/// Guess the file category by extension.
///
/// - Parameter ext: File extension, with or without leading dot (e.g. "png" or ".png").
/// - Returns: A `FileCategory` if found, otherwise `nil`.
func guessCategory(for ext: String) -> FileCategory? {
    let trimmed = ext.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return nil }

    let withoutDot: String
    if trimmed.hasPrefix(".") {
        withoutDot = String(trimmed.dropFirst())
    } else {
        withoutDot = trimmed
    }

    let normalized = withoutDot.lowercased()

    for category in supportedFileTypes.values {
        if category.extensions.contains(normalized) {
            return category
        }
    }

    return nil
}

// MARK: - Demo (executed when run as a script)

/// Print all supported categories and their extensions.
func printSupportedCategories() {
    print("Supported categories and extensions:\n")
    for key in CategoryKey.allCases {
        if let cat = supportedFileTypes[key] {
            let joined = cat.extensions.joined(separator: ", ")
            print("- \(cat.label) [\(cat.key.rawValue)]: \(joined)")
        }
    }
}

#if DEBUG
// In a Swift package/app you might not want to execute script-style code automatically,
// so you can wrap the demo in a DEBUG block or remove this section entirely.
#endif

// When run with `swift sample.swift`, the top-level code below will execute.
printSupportedCategories()

print("\nTry guessing a category (e.g. 'png', '.mp4', 'docx'):")
print(">> ", terminator: "")
if let input = readLine(strippingNewline: true), !input.isEmpty {
    if let category = guessCategory(for: input) {
        print("Extension '\(input)' belongs to: \(category.label) (\(category.key.rawValue))")
    } else {
        print("Extension '\(input)' is not in the demo list.")
    }
}
