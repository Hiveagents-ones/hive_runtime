#!/usr/bin/env bash
# sample.sh - Supported file types configuration demo
#
# This shell script prints some example supported file types grouped by
# category (image / video / audio / document / code) and provides a simple
# helper function to guess the category by extension.
#
# Usage:
#   ./sample.sh                 # print all supported categories and extensions
#   ./sample.sh png             # guess category for "png"
#   ./sample.sh .mp4            # guess category for ".mp4"

set -euo pipefail

IMAGE_EXTENSIONS=(jpg jpeg png gif webp svg bmp ico avif tiff heic heif)
VIDEO_EXTENSIONS=(mp4 webm ogg mov avi mkv flv wmv m4v 3gp)
AUDIO_EXTENSIONS=(mp3 wav flac aac m4a wma opus aiff)
DOCUMENT_EXTENSIONS=(pdf txt md doc docx xls xlsx ppt pptx csv)
CODE_EXTENSIONS=(js ts jsx tsx css scss html json yaml yml py java go c cpp php)

print_categories() {
  echo "Supported categories and extensions:"
  echo

  echo "- 图片 (Image) [image]:"
  echo "  ${IMAGE_EXTENSIONS[*]}"
  echo
  echo "- 视频 (Video) [video]:"
  echo "  ${VIDEO_EXTENSIONS[*]}"
  echo
  echo "- 音频 (Audio) [audio]:"
  echo "  ${AUDIO_EXTENSIONS[*]}"
  echo
  echo "- 文档 (Document) [document]:"
  echo "  ${DOCUMENT_EXTENSIONS[*]}"
  echo
  echo "- 代码 / 配置 (Code / Config) [code]:"
  echo "  ${CODE_EXTENSIONS[*]}"
  echo
}

# Normalize extension: trim spaces, remove leading dot, lowercase (ASCII only)
normalize_ext() {
  local ext="$1"
  # Trim leading/trailing spaces
  ext="${ext#"${ext%%[![:space:]]*}"}"
  ext="${ext%"${ext##*[![:space:]]}"}"
  # Remove leading dot
  [[ "$ext" == .* ]] && ext="${ext:1}"
  # Lowercase (bash-specific)
  ext="${ext,,}"
  echo "$ext"
}

# Check if value is in array
in_array() {
  local needle="$1"; shift
  local item
  for item in "$@"; do
    [[ "$item" == "$needle" ]] && return 0
  done
  return 1
}

guess_category() {
  local ext_raw="$1"
  local ext
  ext="$(normalize_ext "$ext_raw")"

  if [[ -z "$ext" ]]; then
    echo "Empty extension."
    return 1
  fi

  if in_array "$ext" "${IMAGE_EXTENSIONS[@]}"; then
    echo "Extension '$ext_raw' belongs to: 图片 (Image) [image]"
    return 0
  fi

  if in_array "$ext" "${VIDEO_EXTENSIONS[@]}"; then
    echo "Extension '$ext_raw' belongs to: 视频 (Video) [video]"
    return 0
  fi

  if in_array "$ext" "${AUDIO_EXTENSIONS[@]}"; then
    echo "Extension '$ext_raw' belongs to: 音频 (Audio) [audio]"
    return 0
  fi

  if in_array "$ext" "${DOCUMENT_EXTENSIONS[@]}"; then
    echo "Extension '$ext_raw' belongs to: 文档 (Document) [document]"
    return 0
  fi

  if in_array "$ext" "${CODE_EXTENSIONS[@]}"; then
    echo "Extension '$ext_raw' belongs to: 代码 / 配置 (Code / Config) [code]"
    return 0
  fi

  echo 'Extension "'"$ext_raw"'" is not in the demo list.'
  return 1
}

main() {
  if [[ $# -eq 0 ]]; then
    print_categories
  else
    guess_category "$1"
  fi
}

main "$@"
