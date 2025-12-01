// sample.go - Supported file types configuration demo.
//
// This Go package defines some example supported file types grouped by
// category (image / video / audio / document / code) and provides helper
// functions to work with them.
//
// You can adjust the categories and extensions to match your own project.

package main

import (
	"bufio"
	"fmt"
	"os"
	"strings"
)

// CategoryKey represents the key of a file category.
type CategoryKey string

const (
	CategoryImage   CategoryKey = "image"
	CategoryVideo   CategoryKey = "video"
	CategoryAudio   CategoryKey = "audio"
	CategoryDocument CategoryKey = "document"
	CategoryCode     CategoryKey = "code"
)

// FileCategory groups extensions under a human-readable label.
type FileCategory struct {
	Key        CategoryKey
	Label      string
	Extensions []string
}

// SupportedFileTypes is a map of all demo categories.
var SupportedFileTypes = map[CategoryKey]FileCategory{
	CategoryImage: {
		Key:   CategoryImage,
		Label: "图片 (Image)",
		Extensions: []string{
			"jpg", "jpeg", "png", "gif", "webp", "svg",
			"bmp", "ico", "avif", "tiff", "heic", "heif",
		},
	},
	CategoryVideo: {
		Key:   CategoryVideo,
		Label: "视频 (Video)",
		Extensions: []string{
			"mp4", "webm", "ogg", "mov", "avi",
			"mkv", "flv", "wmv", "m4v", "3gp",
		},
	},
	CategoryAudio: {
		Key:   CategoryAudio,
		Label: "音频 (Audio)",
		Extensions: []string{
			"mp3", "wav", "flac", "aac", "m4a",
			"wma", "opus", "aiff",
		},
	},
	CategoryDocument: {
		Key:   CategoryDocument,
		Label: "文档 (Document)",
		Extensions: []string{
			"pdf", "txt", "md", "doc", "docx",
			"xls", "xlsx", "ppt", "pptx", "csv",
		},
	},
	CategoryCode: {
		Key:   CategoryCode,
		Label: "代码 / 配置 (Code / Config)",
		Extensions: []string{
			"js", "ts", "jsx", "tsx", "css", "scss", "html",
			"json", "yaml", "yml", "py", "java", "go", "c",
			"cpp", "php",
		},
	},
}

// GuessCategory tries to find the category for a given extension.
// ext can include a leading dot (e.g. ".png") or just "png".
func GuessCategory(ext string) *FileCategory {
	if ext == "" {
		return nil
	}
	normalized := strings.ToLower(strings.TrimPrefix(ext, "."))
	for _, cat := range SupportedFileTypes {
		for _, e := range cat.Extensions {
			if normalized == e {
				// create a copy so callers don't accidentally mutate global data
				copyCat := cat
				return &copyCat
			}
		}
	}
	return nil
}

func main() {
	fmt.Println("Supported categories and extensions:\n")
	for _, cat := range SupportedFileTypes {
		fmt.Printf("- %s [%s]: %s\n",
			cat.Label,
			cat.Key,
			strings.Join(cat.Extensions, ", "),
		)
	}

	fmt.Println("\nTry guessing a category (e.g. 'png', '.mp4', 'docx'):")
	reader := bufio.NewReader(os.Stdin)
	input, err := reader.ReadString('\n')
	if err != nil {
		return
	}
	input = strings.TrimSpace(input)
	if input == "" {
		return
	}

	cat := GuessCategory(input)
	if cat != nil {
		fmt.Printf("Extension '%s' belongs to: %s (%s)\n", input, cat.Label, cat.Key)
	} else {
		fmt.Printf("Extension '%s' is not in the demo list.\n", input)
	}
}
