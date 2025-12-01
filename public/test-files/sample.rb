# sample.rb - Supported file types configuration demo.
#
# This Ruby script defines some example supported file types grouped by
# category (image / video / audio / document / code) and provides a helper
# method to guess the category by extension.
#
# You can require this file in your project, or run it directly as a CLI demo.

# Represents a file category with a key, label and list of extensions.
class FileCategory
  attr_reader :key, :label, :extensions

  # @param key [String] category key, e.g. "image"
  # @param label [String] human-readable label, e.g. "图片 (Image)"
  # @param extensions [Array<String>] list of extensions without leading dot
  def initialize(key:, label:, extensions:)
    @key = key
    @label = label
    @extensions = extensions.freeze
  end

  def to_s
    "#<FileCategory key=#{key.inspect} label=#{label.inspect} extensions=#{extensions.inspect}>"
  end
end

SUPPORTED_FILE_TYPES = {
  "image" => FileCategory.new(
    key: "image",
    label: "图片 (Image)",
    extensions: %w[
      jpg jpeg png gif webp svg
      bmp ico avif tiff heic heif
    ]
  ),
  "video" => FileCategory.new(
    key: "video",
    label: "视频 (Video)",
    extensions: %w[
      mp4 webm ogg mov avi
      mkv flv wmv m4v 3gp
    ]
  ),
  "audio" => FileCategory.new(
    key: "audio",
    label: "音频 (Audio)",
    extensions: %w[
      mp3 wav flac aac m4a
      wma opus aiff
    ]
  ),
  "document" => FileCategory.new(
    key: "document",
    label: "文档 (Document)",
    extensions: %w[
      pdf txt md doc docx
      xls xlsx ppt pptx csv
    ]
  ),
  "code" => FileCategory.new(
    key: "code",
    label: "代码 / 配置 (Code / Config)",
    extensions: %w[
      js ts jsx tsx css scss html
      json yaml yml py java go c
      cpp php
    ]
  )
}.freeze

# Guess the file category by extension.
#
# @param ext [String] file extension, with or without leading dot (e.g. "png" or ".png")
# @return [FileCategory, nil]
def guess_category(ext)
  return nil if ext.nil? || ext.strip.empty?

  normalized = ext.strip
  normalized = normalized[1..] if normalized.start_with?(".")
  normalized = normalized.downcase

  SUPPORTED_FILE_TYPES.values.find do |category|
    category.extensions.include?(normalized)
  end
end

# If executed directly (not required from another file), run a small CLI demo.
if $PROGRAM_NAME == __FILE__
  puts "Supported categories and extensions:\n\n"

  SUPPORTED_FILE_TYPES.each_value do |category|
    puts "- #{category.label} [#{category.key}]: #{category.extensions.join(', ')}"
  end

  print "\nTry guessing a category (e.g. 'png', '.mp4', 'docx'):\n>> "
  input = $stdin.gets
  if input
    input = input.strip
    category = guess_category(input)
    if category
      puts "Extension '#{input}' belongs to: #{category.label} (#{category.key})"
    else
      puts "Extension '#{input}' is not in the demo list."
    end
  end
end
