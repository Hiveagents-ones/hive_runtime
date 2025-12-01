# 支持的文件类型示例（Markdown）

本文件是一个示例，用于展示如何在文档中描述“支持的文件类型”配置。

你可以根据自己的项目需要，对下面的分组和扩展名进行增删修改。

---

## 元信息

- 版本：`1.0`
- 描述：示例文件类型配置

---

## 图片 (Image)

**扩展名：**

`jpg` `jpeg` `png` `gif` `webp` `svg` `bmp` `ico` `avif` `tiff` `heic` `heif`

示例：

```markdown
![示例图片](example.jpg)
```

---

## 视频 (Video)

**扩展名：**

`mp4` `webm` `ogg` `mov` `avi` `mkv` `flv` `wmv` `m4v` `3gp`

示例：

```markdown
<video src="example.mp4" controls></video>
```

---

## 音频 (Audio)

**扩展名：**

`mp3` `wav` `flac` `aac` `m4a` `wma` `opus` `aiff`

示例：

```markdown
[示例音频](example.mp3)
```

---

## 文档 (Document)

**扩展名：**

`pdf` `txt` `md` `doc` `docx` `xls` `xlsx` `ppt` `pptx` `csv`

示例：

```markdown
[查看文档](example.pdf)
```

---

## 代码 / 配置 (Code / Config)

**扩展名：**

`js` `ts` `jsx` `tsx` `css` `scss` `html` `json` `yaml` `yml` `py` `java` `go` `c` `cpp` `php`

示例代码块：

```js
const supportedImageExtensions = [
  "jpg", "jpeg", "png", "gif", "webp", "svg",
  "bmp", "ico", "avif", "tiff", "heic", "heif"
];
```

---

## 备注

- 上述列表仅作为示例，你可以：
  - 按实际业务裁剪支持的格式；
  - 将该文档与 JSON / YAML / ENV 等配置文件对应起来；
  - 在前端/后端统一读取同一套配置，避免重复维护。
