// sample.ts - simple test TypeScript file

// Define a type alias for supported image format strings
export type ImageFormat =
  | "jpg"
  | "jpeg"
  | "png"
  | "gif"
  | "webp"
  | "svg"
  | "bmp"
  | "ico"
  | "avif"
  | "tiff"
  | "heic"
  | "heif";

// Array of supported image formats
export const imageFormats: ImageFormat[] = [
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
  "heif"
];

// A simple interface for a file item
export interface FileItem {
  name: string;
  sizeInBytes: number;
  format: ImageFormat;
}

// Log all supported formats
export function logFormats(): void {
  console.log("Supported image formats:", imageFormats.join(", "));
}

// Example: create a demo file item
export const demoFile: FileItem = {
  name: "example",
  sizeInBytes: 1024,
  format: "png"
};

// Auto-run when executed directly (in environments that support require.main)
declare const require: any;
declare const module: any;

try {
  if (typeof require !== "undefined" && typeof module !== "undefined" && require.main === module) {
    logFormats();
    console.log("Demo file:", demoFile);
  }
} catch {
  // Ignore if require/module are not available (e.g., in browser)
}
