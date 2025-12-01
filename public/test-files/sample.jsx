// sample.jsx - simple React component demo

import React from "react";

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
  "heif",
];

export function ImageFormatList() {
  return (
    <div style={{ fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif", padding: "16px" }}>
      <h1>Supported Image Formats</h1>
      <p>Below is a list of supported image file extensions:</p>
      <ul>
        {imageFormats.map((ext) => (
          <li key={ext}>
            <code>.{ext}</code>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Default export for convenience
export default ImageFormatList;
