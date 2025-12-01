// sample.java - Supported file types configuration demo.
//
// This is a simple Java class that groups some common file extensions
// into categories (image / video / audio / document / code) and provides
// a helper method to guess the category by extension.

import java.util.*;

public class SupportedFileTypes {

    public enum CategoryKey {
        IMAGE,
        VIDEO,
        AUDIO,
        DOCUMENT,
        CODE
    }

    public static final class FileCategory {
        private final CategoryKey key;
        private final String label;
        private final List<String> extensions;

        public FileCategory(CategoryKey key, String label, List<String> extensions) {
            this.key = key;
            this.label = label;
            this.extensions = Collections.unmodifiableList(new ArrayList<>(extensions));
        }

        public CategoryKey getKey() {
            return key;
        }

        public String getLabel() {
            return label;
        }

        public List<String> getExtensions() {
            return extensions;
        }

        @Override
        public String toString() {
            return "FileCategory{" +
                    "key=" + key +
                    ", label='" + label + '\'' +
                    ", extensions=" + extensions +
                    '}';
        }
    }

    public static final Map<CategoryKey, FileCategory> SUPPORTED_FILE_TYPES = createSupportedFileTypes();

    private static Map<CategoryKey, FileCategory> createSupportedFileTypes() {
        Map<CategoryKey, FileCategory> map = new LinkedHashMap<>();

        map.put(CategoryKey.IMAGE, new FileCategory(
                CategoryKey.IMAGE,
                "图片 (Image)",
                Arrays.asList(
                        "jpg", "jpeg", "png", "gif", "webp", "svg",
                        "bmp", "ico", "avif", "tiff", "heic", "heif"
                )
        ));

        map.put(CategoryKey.VIDEO, new FileCategory(
                CategoryKey.VIDEO,
                "视频 (Video)",
                Arrays.asList(
                        "mp4", "webm", "ogg", "mov", "avi",
                        "mkv", "flv", "wmv", "m4v", "3gp"
                )
        ));

        map.put(CategoryKey.AUDIO, new FileCategory(
                CategoryKey.AUDIO,
                "音频 (Audio)",
                Arrays.asList(
                        "mp3", "wav", "flac", "aac", "m4a",
                        "wma", "opus", "aiff"
                )
        ));

        map.put(CategoryKey.DOCUMENT, new FileCategory(
                CategoryKey.DOCUMENT,
                "文档 (Document)",
                Arrays.asList(
                        "pdf", "txt", "md", "doc", "docx",
                        "xls", "xlsx", "ppt", "pptx", "csv"
                )
        ));

        map.put(CategoryKey.CODE, new FileCategory(
                CategoryKey.CODE,
                "代码 / 配置 (Code / Config)",
                Arrays.asList(
                        "js", "ts", "jsx", "tsx", "css", "scss", "html",
                        "json", "yaml", "yml", "py", "java", "go", "c",
                        "cpp", "php"
                )
        ));

        return Collections.unmodifiableMap(map);
    }

    /**
     * Guess the file category by extension.
     *
     * @param ext file extension, with or without leading dot (e.g. "png" or ".png")
     * @return Optional containing the FileCategory if matched, otherwise Optional.empty()
     */
    public static Optional<FileCategory> guessCategory(String ext) {
        if (ext == null || ext.isEmpty()) {
            return Optional.empty();
        }
        String normalized = ext.toLowerCase(Locale.ROOT).replaceFirst("^\.", "");

        for (FileCategory category : SUPPORTED_FILE_TYPES.values()) {
            if (category.getExtensions().contains(normalized)) {
                return Optional.of(category);
            }
        }
        return Optional.empty();
    }

    public static void main(String[] args) {
        System.out.println("Supported categories and extensions:\n");
        for (Map.Entry<CategoryKey, FileCategory> entry : SUPPORTED_FILE_TYPES.entrySet()) {
            FileCategory cat = entry.getValue();
            System.out.println("- " + cat.getLabel() + " [" + cat.getKey() + "]: " + String.join(", ", cat.getExtensions()));
        }

        System.out.println("\nTry guessing a category (e.g. 'png', '.mp4', 'docx'):");
        try (Scanner scanner = new Scanner(System.in)) {
            if (scanner.hasNextLine()) {
                String input = scanner.nextLine().trim();
                Optional<FileCategory> cat = guessCategory(input);
                if (cat.isPresent()) {
                    System.out.println("Extension '" + input + "' belongs to: " + cat.get().getLabel() +
                            " (" + cat.get().getKey() + ")");
                } else {
                    System.out.println("Extension '" + input + "' is not in the demo list.");
                }
            }
        }
    }
}
