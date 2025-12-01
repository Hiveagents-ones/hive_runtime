// sample.js - simple test script

// List of some supported image formats
const imageFormats = [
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

function logFormats() {
  console.log("Supported image formats:", imageFormats.join(", "));
}

// auto-run on load
logFormats();

// also export for module usage
export { imageFormats, logFormats };
