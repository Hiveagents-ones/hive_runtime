// sample.kt - Supported file types configuration demo.
//
// This Kotlin file defines some example supported file types grouped by
// category (image / video / audio / document / code) and provides a helper
// function to guess the category by extension.
//
// You can drop this into a Kotlin/JVM project and adjust the categories/extensions
// to match your needs.

package demo.filetypes

enum class CategoryKey {
    IMAGE,
    VIDEO,
    AUDIO,
    DOCUMENT,
    CODE
}

data class FileCategory(
    val key: CategoryKey,
    val label: String,
    val extensions: List<String>
)

val SUPPORTED_FILE_TYPES: Map<CategoryKey, FileCategory> = mapOf(
    CategoryKey.IMAGE to FileCategory(
        key = CategoryKey.IMAGE,
        label = "图片 (Image)",
        extensions = listOf(
            "jpg", "jpeg", "png", "gif", "webp", "svg",
            "bmp", "ico", "avif", "tiff", "heic", "heif"
        )
    ),
    CategoryKey.VIDEO to FileCategory(
        key = CategoryKey.VIDEO,
        label = "视频 (Video)",
        extensions = listOf(
            "mp4", "webm", "ogg", "mov", "avi",
            "mkv", "flv", "wmv", "m4v", "3gp"
        )
    ),
    CategoryKey.AUDIO to FileCategory(
        key = CategoryKey.AUDIO,
        label = "音频 (Audio)",
        extensions = listOf(
            "mp3", "wav", "flac", "aac", "m4a",
            "wma", "opus", "aiff"
        )
    ),
    CategoryKey.DOCUMENT to FileCategory(
        key = CategoryKey.DOCUMENT,
        label = "文档 (Document)",
        extensions = listOf(
            "pdf", "txt", "md", "doc", "docx",
            "xls", "xlsx", "ppt", "pptx", "csv"
        )
    ),
    CategoryKey.CODE to FileCategory(
        key = CategoryKey.CODE,
        label = "代码 / 配置 (Code / Config)",
        extensions = listOf(
            "js", "ts", "jsx", "tsx", "css", "scss", "html",
            "json", "yaml", "yml", "py", "java", "go", "c",
            "cpp", "php"
        )
    )
)

/**
 * Guess the file category by extension.
 *
 * @param ext File extension, with or without leading dot (e.g. "png" or ".png").
 * @return FileCategory if found, otherwise null.
 */
fun guessCategory(ext: String?): FileCategory? {
    if (ext == null) return null
    val trimmed = ext.trim()
    if (trimmed.isEmpty()) return null

    val withoutDot = if (trimmed.startsWith(".")) trimmed.drop(1) else trimmed
    val normalized = withoutDot.lowercase()

    return SUPPORTED_FILE_TYPES.values.firstOrNull { category ->
        normalized in category.extensions
    }
}

// Small CLI-style demo if you run this with a main() entry in a JVM environment.
fun main() {
    println("Supported categories and extensions:\n")
    SUPPORTED_FILE_TYPES.values.forEach { category ->
        println("- ${category.label} [${category.key}]: ${category.extensions.joinToString()}")
    }

    print("\nTry guessing a category (e.g. 'png', '.mp4', 'docx'):\n>> ")
    val input = readLine()?.trim().orEmpty()
    if (input.isEmpty()) return

    val category = guessCategory(input)
    if (category != null) {
        println("Extension '$input' belongs to: ${category.label} (${category.key})")
    } else {
        println("Extension '$input' is not in the demo list.")
    }
}
