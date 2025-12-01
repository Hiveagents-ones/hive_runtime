"""sample.py - Supported file types configuration demo.

This module defines some example supported file types grouped by category.
You can import `SUPPORTED_FILE_TYPES` in your project and adjust as needed.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List


@dataclass(frozen=True)
class FileCategory:
    """Represents a group of file extensions, such as image / video / audio."""

    key: str
    label: str
    extensions: List[str]


SUPPORTED_FILE_TYPES: Dict[str, FileCategory] = {
    "image": FileCategory(
        key="image",
        label="图片 (Image)",
        extensions=[
            "jpg",
            "jpeg",
            "png",
            "gif",
            "webp",
            "svg",
            "bmp",
            "ico",
            "avif",
            "tiff",
            "heic",
            "heif",
        ],
    ),
    "video": FileCategory(
        key="video",
        label="视频 (Video)",
        extensions=[
            "mp4",
            "webm",
            "ogg",
            "mov",
            "avi",
            "mkv",
            "flv",
            "wmv",
            "m4v",
            "3gp",
        ],
    ),
    "audio": FileCategory(
        key="audio",
        label="音频 (Audio)",
        extensions=[
            "mp3",
            "wav",
            "flac",
            "aac",
            "m4a",
            "wma",
            "opus",
            "aiff",
        ],
    ),
    "document": FileCategory(
        key="document",
        label="文档 (Document)",
        extensions=[
            "pdf",
            "txt",
            "md",
            "doc",
            "docx",
            "xls",
            "xlsx",
            "ppt",
            "pptx",
            "csv",
        ],
    ),
    "code": FileCategory(
        key="code",
        label="代码 / 配置 (Code / Config)",
        extensions=[
            "js",
            "ts",
            "jsx",
            "tsx",
            "css",
            "scss",
            "html",
            "json",
            "yaml",
            "yml",
            "py",
            "java",
            "go",
            "c",
            "cpp",
            "php",
        ],
    ),
}


def guess_category(ext: str) -> FileCategory | None:
    """Guess the category for a given file extension.

    Example:
        >>> guess_category("png").key
        'image'
    """
    normalized = ext.lower().lstrip(".")
    for category in SUPPORTED_FILE_TYPES.values():
        if normalized in category.extensions:
            return category
    return None


if __name__ == "__main__":
    # Small demo when running this file directly
    print("Supported categories and extensions:\n")
    for key, category in SUPPORTED_FILE_TYPES.items():
        print(f"- {category.label} [{key}]: {', '.join(category.extensions)}")

    print("\nTry guessing a category (e.g. 'png', '.mp4', 'docx'):")
    try:
        user_input = input(">> ").strip()
        cat = guess_category(user_input)
        if cat:
            print(f"Extension '{user_input}' belongs to: {cat.label} ({cat.key})")
        else:
            print(f"Extension '{user_input}' is not in the demo list.")
    except (EOFError, KeyboardInterrupt):
        pass
