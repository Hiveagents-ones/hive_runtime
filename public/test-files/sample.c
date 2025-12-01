// sample.c - Supported file types configuration demo.
//
// This C program defines some example supported file types grouped by
// category (image / video / audio / document / code) and provides a helper
// function to guess the category by extension.
//
// You can adjust the categories and extensions to match your own project.

#include <stdio.h>
#include <string.h>
#include <ctype.h>

typedef struct {
    const char *key;
    const char *label;
    const char **extensions;
    int ext_count;
} FileCategory;

/* --- Image extensions --- */
static const char *IMAGE_EXTENSIONS[] = {
    "jpg", "jpeg", "png", "gif", "webp", "svg",
    "bmp", "ico", "avif", "tiff", "heic", "heif"
};

/* --- Video extensions --- */
static const char *VIDEO_EXTENSIONS[] = {
    "mp4", "webm", "ogg", "mov", "avi",
    "mkv", "flv", "wmv", "m4v", "3gp"
};

/* --- Audio extensions --- */
static const char *AUDIO_EXTENSIONS[] = {
    "mp3", "wav", "flac", "aac", "m4a",
    "wma", "opus", "aiff"
};

/* --- Document extensions --- */
static const char *DOCUMENT_EXTENSIONS[] = {
    "pdf", "txt", "md", "doc", "docx",
    "xls", "xlsx", "ppt", "pptx", "csv"
};

/* --- Code / Config extensions --- */
static const char *CODE_EXTENSIONS[] = {
    "js", "ts", "jsx", "tsx", "css", "scss", "html",
    "json", "yaml", "yml", "py", "java", "go", "c",
    "cpp", "php"
};

/* All categories */
static FileCategory CATEGORIES[] = {
    {
        "image",
        "图片 (Image)",
        IMAGE_EXTENSIONS,
        (int)(sizeof(IMAGE_EXTENSIONS) / sizeof(IMAGE_EXTENSIONS[0]))
    },
    {
        "video",
        "视频 (Video)",
        VIDEO_EXTENSIONS,
        (int)(sizeof(VIDEO_EXTENSIONS) / sizeof(VIDEO_EXTENSIONS[0]))
    },
    {
        "audio",
        "音频 (Audio)",
        AUDIO_EXTENSIONS,
        (int)(sizeof(AUDIO_EXTENSIONS) / sizeof(AUDIO_EXTENSIONS[0]))
    },
    {
        "document",
        "文档 (Document)",
        DOCUMENT_EXTENSIONS,
        (int)(sizeof(DOCUMENT_EXTENSIONS) / sizeof(DOCUMENT_EXTENSIONS[0]))
    },
    {
        "code",
        "代码 / 配置 (Code / Config)",
        CODE_EXTENSIONS,
        (int)(sizeof(CODE_EXTENSIONS) / sizeof(CODE_EXTENSIONS[0]))
    }
};

static const int CATEGORY_COUNT = (int)(sizeof(CATEGORIES) / sizeof(CATEGORIES[0]));

/* Helper: lowercase a string in-place (ASCII-only is enough for extensions). */
void to_lower_ascii(char *s) {
    for (; *s; ++s) {
        if (*s >= 'A' && *s <= 'Z') {
            *s = (char)(*s - 'A' + 'a');
        }
    }
}

/* Helper: trim leading dot and spaces, and lowercase into output buffer. */
void normalize_extension(const char *input, char *output, size_t out_size) {
    if (!input || !output || out_size == 0) {
        return;
    }

    /* Skip leading spaces */
    while (*input == ' ' || *input == '\t' || *input == '\n' || *input == '\r') {
        input++;
    }

    /* Skip leading dot if present */
    if (*input == '.') {
        input++;
    }

    /* Copy until whitespace or end, but not exceeding buffer */
    size_t i = 0;
    while (*input && !isspace((unsigned char)*input) && i + 1 < out_size) {
        output[i++] = *input++;
    }
    output[i] = '\0';

    to_lower_ascii(output);
}

/* Guess the file category by extension.
 * Returns a pointer to a FileCategory in CATEGORIES, or NULL if not found.
 */
const FileCategory *guess_category(const char *ext) {
    char normalized[64];

    normalize_extension(ext, normalized, sizeof(normalized));
    if (normalized[0] == '\0') {
        return NULL;
    }

    for (int i = 0; i < CATEGORY_COUNT; ++i) {
        FileCategory *cat = &CATEGORIES[i];
        for (int j = 0; j < cat->ext_count; ++j) {
            if (strcmp(normalized, cat->extensions[j]) == 0) {
                return cat;
            }
        }
    }

    return NULL;
}

int main(void) {
    printf("Supported categories and extensions:\n\n");
    for (int i = 0; i < CATEGORY_COUNT; ++i) {
        FileCategory *cat = &CATEGORIES[i];
        printf("- %s [%s]: ", cat->label, cat->key);
        for (int j = 0; j < cat->ext_count; ++j) {
            printf("%s", cat->extensions[j]);
            if (j < cat->ext_count - 1) {
                printf(", ");
            }
        }
        printf("\n");
    }

    printf("\nTry guessing a category (e.g. 'png', '.mp4', 'docx'):\n");
    printf(">> ");
    fflush(stdout);

    char input[128];
    if (!fgets(input, sizeof(input), stdin)) {
        return 0;
    }

    /* Remove trailing newline if present */
    size_t len = strlen(input);
    if (len > 0 && (input[len - 1] == '\n' || input[len - 1] == '\r')) {
        input[len - 1] = '\0';
    }

    const FileCategory *cat = guess_category(input);
    if (cat) {
        printf("Extension '%s' belongs to: %s (%s)\n", input, cat->label, cat->key);
    } else {
        printf("Extension '%s' is not in the demo list.\n", input);
    }

    return 0;
}
