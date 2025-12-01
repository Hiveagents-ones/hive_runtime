<?php
// sample.php - Supported file types configuration demo.
//
// This PHP script defines some example supported file types grouped by
// category (image / video / audio / document / code) and provides a helper
// function to guess the category by extension.
//
// You can include this file in your project and adjust the data structure
// as needed.

declare(strict_types=1);

/**
 * Represents a file category with a key, label and list of extensions.
 */
class FileCategory
{
    /** @var string */
    public string $key;

    /** @var string */
    public string $label;

    /** @var string[] */
    public array $extensions;

    /**
     * @param string   $key
     * @param string   $label
     * @param string[] $extensions
     */
    public function __construct(string $key, string $label, array $extensions)
    {
        $this->key = $key;
        $this->label = $label;
        $this->extensions = $extensions;
    }
}

/** @var array<string, FileCategory> */
$SUPPORTED_FILE_TYPES = [
    'image' => new FileCategory(
        'image',
        '图片 (Image)',
        [
            'jpg', 'jpeg', 'png', 'gif', 'webp', 'svg',
            'bmp', 'ico', 'avif', 'tiff', 'heic', 'heif',
        ]
    ),
    'video' => new FileCategory(
        'video',
        '视频 (Video)',
        [
            'mp4', 'webm', 'ogg', 'mov', 'avi',
            'mkv', 'flv', 'wmv', 'm4v', '3gp',
        ]
    ),
    'audio' => new FileCategory(
        'audio',
        '音频 (Audio)',
        [
            'mp3', 'wav', 'flac', 'aac', 'm4a',
            'wma', 'opus', 'aiff',
        ]
    ),
    'document' => new FileCategory(
        'document',
        '文档 (Document)',
        [
            'pdf', 'txt', 'md', 'doc', 'docx',
            'xls', 'xlsx', 'ppt', 'pptx', 'csv',
        ]
    ),
    'code' => new FileCategory(
        'code',
        '代码 / 配置 (Code / Config)',
        [
            'js', 'ts', 'jsx', 'tsx', 'css', 'scss', 'html',
            'json', 'yaml', 'yml', 'py', 'java', 'go', 'c',
            'cpp', 'php',
        ]
    ),
];

/**
 * Guess the file category by extension.
 *
 * @param string $ext File extension, with or without leading dot (e.g. "png" or ".png").
 *
 * @return FileCategory|null
 */
function guess_category(string $ext): ?FileCategory
{
    global $SUPPORTED_FILE_TYPES;

    $ext = trim($ext);
    if ($ext === '') {
        return null;
    }

    // Remove leading dot if present.
    if ($ext[0] === '.') {
        $ext = substr($ext, 1);
    }

    $normalized = strtolower($ext);

    foreach ($SUPPORTED_FILE_TYPES as $category) {
        if (in_array($normalized, $category->extensions, true)) {
            return $category;
        }
    }

    return null;
}

// If executed directly via CLI, run a small demo.
if (php_sapi_name() === 'cli' && basename(__FILE__) === basename($_SERVER['SCRIPT_FILENAME'])) {
    echo "Supported categories and extensions:

";

    foreach ($SUPPORTED_FILE_TYPES as $category) {
        echo "- {$category->label} [{$category->key}]: " . implode(', ', $category->extensions) . PHP_EOL;
    }

    echo "
Try guessing a category (e.g. 'png', '.mp4', 'docx'):
>> ";
    $handle = fopen('php://stdin', 'r');
    if ($handle !== false) {
        $input = fgets($handle);
        if ($input !== false) {
            $input = trim($input);
            $category = guess_category($input);
            if ($category !== null) {
                echo "Extension '{$input}' belongs to: {$category->label} ({$category->key})" . PHP_EOL;
            } else {
                echo "Extension '{$input}' is not in the demo list." . PHP_EOL;
            }
        }
        fclose($handle);
    }
}
