<script lang="ts">
  type Category = {
    type: string;
    label: string;
    extensions: string[];
  };

  const tags = ['图片', '视频', '音频', '文档', '代码'];

  const categories: Category[] = [
    {
      type: 'image',
      label: '图片 (Image)',
      extensions: [
        'jpg',
        'jpeg',
        'png',
        'gif',
        'webp',
        'svg',
        'bmp',
        'ico',
        'avif',
        'tiff',
        'heic',
        'heif'
      ]
    },
    {
      type: 'video',
      label: '视频 (Video)',
      extensions: [
        'mp4',
        'webm',
        'ogg',
        'mov',
        'avi',
        'mkv',
        'flv',
        'wmv',
        'm4v',
        '3gp'
      ]
    },
    {
      type: 'audio',
      label: '音频 (Audio)',
      extensions: [
        'mp3',
        'wav',
        'flac',
        'aac',
        'm4a',
        'wma',
        'opus',
        'aiff'
      ]
    },
    {
      type: 'document',
      label: '文档 (Document)',
      extensions: [
        'pdf',
        'txt',
        'md',
        'doc',
        'docx',
        'xls',
        'xlsx',
        'ppt',
        'pptx',
        'csv'
      ]
    },
    {
      type: 'code',
      label: '代码 / 配置 (Code / Config)',
      extensions: [
        'js',
        'ts',
        'jsx',
        'tsx',
        'css',
        'scss',
        'html',
        'json',
        'yaml',
        'yml',
        'py',
        'java',
        'go',
        'c',
        'cpp',
        'php'
      ]
    }
  ];
</script>

<div class="formats-page">
  <div class="formats-card">
    <header class="formats-header">
      <div>
        <div class="formats-title">
          支持的文件类型
          <span class="formats-badge">Svelte Demo</span>
        </div>
        <p class="formats-subtitle">
          以下为按类别整理的常见文件扩展名，你可以根据实际项目进行增删。
        </p>
      </div>
    </header>

    <div class="formats-tags">
      {#each tags as tag}
        <span class="formats-tag-pill">{tag}</span>
      {/each}
    </div>

    <section class="formats-table" aria-label="supported file types">
      <div class="formats-row header">
        <div>类型</div>
        <div>扩展名</div>
      </div>

      {#each categories as category (category.type)}
        <div class="formats-row">
          <div class="formats-cell formats-type">
            {category.label}
          </div>
          <div class="formats-cell">
            <div class="formats-ext-list">
              {#each category.extensions as ext}
                <span class="formats-ext-chip">.{ext}</span>
              {/each}
            </div>
          </div>
        </div>
      {/each}
    </section>

    <footer class="formats-footer">
      <div class="formats-status">
        <span class="formats-dot" aria-hidden="true"></span>
        <span>示例配置，仅供参考，可与后端配置同步。</span>
      </div>
      <span>v1.0 · Svelte Component</span>
    </footer>
  </div>
</div>

<style>
  .formats-page {
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2.5rem 1.5rem;
    background: radial-gradient(circle at top, #1e293b, #020617);
    font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    color: #e5e7eb;
  }

  .formats-card {
    width: 100%;
    max-width: 720px;
    background:
      radial-gradient(circle at top left, rgba(56, 189, 248, 0.06), transparent 55%),
      radial-gradient(circle at bottom right, rgba(168, 85, 247, 0.06), transparent 55%),
      #1f2937;
    border-radius: 24px;
    padding: 2rem 2.25rem;
    box-shadow: 0 18px 35px rgba(15, 23, 42, 0.55);
    border: 1px solid rgba(148, 163, 184, 0.25);
    backdrop-filter: blur(18px);
  }

  .formats-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 1.5rem;
  }

  .formats-title {
    font-size: 1.4rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }

  .formats-badge {
    font-size: 0.7rem;
    text-transform: uppercase;
    letter-spacing: 0.12em;
    padding: 0.15rem 0.55rem;
    border-radius: 999px;
    border: 1px solid rgba(148, 163, 184, 0.6);
    color: #9ca3af;
    background-color: rgba(15, 23, 42, 0.85);
  }

  .formats-subtitle {
    font-size: 0.9rem;
    color: #9ca3af;
  }

  .formats-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    margin: 0.75rem 0 1.35rem;
  }

  .formats-tag-pill {
    font-size: 0.78rem;
    padding: 0.25rem 0.7rem;
    border-radius: 999px;
    border: 1px solid rgba(148, 163, 184, 0.4);
    color: #9ca3af;
    background-color: rgba(15, 23, 42, 0.9);
  }

  .formats-table {
    width: 100%;
    border-radius: 18px;
    overflow: hidden;
    background-color: rgba(15, 23, 42, 0.65);
    border: 1px solid #334155;
  }

  .formats-row {
    display: grid;
    grid-template-columns: 1.1fr 2fr;
    gap: 0.25rem;
    padding: 0.75rem 1rem;
    align-items: center;
  }

  .formats-row:nth-child(odd):not(.header) {
    background-color: rgba(15, 23, 42, 0.8);
  }

  .formats-row:nth-child(even):not(.header) {
    background-color: rgba(15, 23, 42, 0.9);
  }

  .formats-row.header {
    font-size: 0.8rem;
    font-weight: 500;
    text-transform: uppercase;
    letter-spacing: 0.14em;
    color: #9ca3af;
    background: linear-gradient(
      to right,
      rgba(56, 189, 248, 0.18),
      rgba(15, 23, 42, 0.8)
    );
    border-bottom: 1px solid #334155;
  }

  .formats-cell {
    font-size: 0.9rem;
  }

  .formats-type {
    font-weight: 500;
  }

  .formats-ext-list {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .formats-ext-chip {
    font-family: 'JetBrains Mono', Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New',
      monospace;
    font-size: 0.8rem;
    padding: 0.18rem 0.55rem;
    border-radius: 999px;
    border: 1px solid rgba(148, 163, 184, 0.4);
    background-color: rgba(15, 23, 42, 0.95);
    color: #38bdf8;
  }

  .formats-footer {
    margin-top: 1.35rem;
    font-size: 0.78rem;
    color: #9ca3af;
    display: flex;
    justify-content: space-between;
    gap: 0.75rem;
    align-items: center;
  }

  .formats-status {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }

  .formats-dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: radial-gradient(circle at center, #4ade80, #16a34a);
    box-shadow: 0 0 10px rgba(34, 197, 94, 0.85);
  }

  @media (max-width: 640px) {
    .formats-card {
      padding: 1.5rem 1.3rem;
      border-radius: 18px;
    }

    .formats-row {
      grid-template-columns: 1fr;
      gap: 0.35rem;
    }

    .formats-header {
      flex-direction: column;
      align-items: flex-start;
    }
  }
</style>
