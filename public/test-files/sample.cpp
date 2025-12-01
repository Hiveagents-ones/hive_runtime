// sample.cpp - Supported file types configuration demo.
//
// This C++ program defines some example supported file types grouped by
// category (image / video / audio / document / code) and provides a helper
// function to guess the category by extension.
//
// You can adjust the categories and extensions to match your own project.

#include <algorithm>
#include <cctype>
#include <iostream>
#include <map>
#include <string>
#include <vector>

struct FileCategory {
    std::string key;
    std::string label;
    std::vector<std::string> extensions;
};

static const std::map<std::string, FileCategory> SUPPORTED_FILE_TYPES = [] {
    std::map<std::string, FileCategory> m;

    m.emplace("image", FileCategory{
        "image",
        "图片 (Image)",
        {
            "jpg", "jpeg", "png", "gif", "webp", "svg",
            "bmp", "ico", "avif", "tiff", "heic", "heif"
        }
    });

    m.emplace("video", FileCategory{
        "video",
        "视频 (Video)",
        {
            "mp4", "webm", "ogg", "mov", "avi",
            "mkv", "flv", "wmv", "m4v", "3gp"
        }
    });

    m.emplace("audio", FileCategory{
        "audio",
        "音频 (Audio)",
        {
            "mp3", "wav", "flac", "aac", "m4a",
            "wma", "opus", "aiff"
        }
    });

    m.emplace("document", FileCategory{
        "document",
        "文档 (Document)",
        {
            "pdf", "txt", "md", "doc", "docx",
            "xls", "xlsx", "ppt", "pptx", "csv"
        }
    });

    m.emplace("code", FileCategory{
        "code",
        "代码 / 配置 (Code / Config)",
        {
            "js", "ts", "jsx", "tsx", "css", "scss", "html",
            "json", "yaml", "yml", "py", "java", "go", "c",
            "cpp", "php"
        }
    });

    return m;
}();

// Helper: trim leading/trailing whitespace.
static std::string trim(const std::string &s) {
    std::size_t start = 0;
    while (start < s.size() && std::isspace(static_cast<unsigned char>(s[start]))) {
        ++start;
    }
    std::size_t end = s.size();
    while (end > start && std::isspace(static_cast<unsigned char>(s[end - 1]))) {
        --end;
    }
    return s.substr(start, end - start);
}

// Helper: normalize extension (remove leading dot, lowercase).
static std::string normalize_extension(const std::string &ext) {
    std::string t = trim(ext);
    if (!t.empty() && t.front() == '.') {
        t.erase(t.begin());
    }
    std::string out;
    out.reserve(t.size());
    for (unsigned char c : t) {
        out.push_back(static_cast<char>(std::tolower(c)));
    }
    return out;
}

// Guess the file category by extension.
// Returns a pointer to a FileCategory in SUPPORTED_FILE_TYPES, or nullptr if not found.
const FileCategory *guess_category(const std::string &ext) {
    std::string normalized = normalize_extension(ext);
    if (normalized.empty()) {
        return nullptr;
    }

    for (const auto &entry : SUPPORTED_FILE_TYPES) {
        const FileCategory &cat = entry.second;
        if (std::find(cat.extensions.begin(), cat.extensions.end(), normalized) != cat.extensions.end()) {
            return &cat;
        }
    }
    return nullptr;
}

int main() {
    std::cout << "Supported categories and extensions:\n\n";
    for (const auto &entry : SUPPORTED_FILE_TYPES) {
        const FileCategory &cat = entry.second;
        std::cout << "- " << cat.label << " [" << cat.key << "]: ";
        for (std::size_t i = 0; i < cat.extensions.size(); ++i) {
            std::cout << cat.extensions[i];
            if (i + 1 < cat.extensions.size()) {
                std::cout << ", ";
            }
        }
        std::cout << "\n";
    }

    std::cout << "\nTry guessing a category (e.g. 'png', '.mp4', 'docx'):\n";
    std::cout << ">> ";
    std::string input;
    if (!std::getline(std::cin, input)) {
        return 0;
    }

    const FileCategory *cat = guess_category(input);
    if (cat) {
        std::cout << "Extension '" << input << "' belongs to: "
                  << cat->label << " (" << cat->key << ")\n";
    } else {
        std::cout << "Extension '" << input << "' is not in the demo list.\n";
    }

    return 0;
}
