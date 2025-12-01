import { useState, useEffect, useCallback } from 'react';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { Copy, Check } from 'lucide-react';
import type { PreviewFile } from '../FilePreviewDialog';
import './PreviewStyles.css';

interface CodePreviewProps {
  file: PreviewFile;
  extension: string;
}

// 扩展名到语言的映射
const extensionToLanguage: Record<string, string> = {
  // JavaScript/TypeScript
  js: 'javascript', jsx: 'jsx', mjs: 'javascript',
  ts: 'typescript', tsx: 'tsx', mts: 'typescript',
  // Python
  py: 'python', pyw: 'python', pyx: 'python',
  // Ruby
  rb: 'ruby', rake: 'ruby', gemspec: 'ruby',
  // Java/JVM
  java: 'java', kt: 'kotlin', kts: 'kotlin',
  scala: 'scala', groovy: 'groovy', gradle: 'groovy',
  // C/C++
  c: 'c', cpp: 'cpp', cc: 'cpp', cxx: 'cpp',
  h: 'c', hpp: 'cpp', hxx: 'cpp', hh: 'cpp',
  // C#
  cs: 'csharp',
  // Go
  go: 'go',
  // Rust
  rs: 'rust',
  // Swift/Objective-C
  swift: 'swift', m: 'objectivec', mm: 'objectivec',
  // PHP
  php: 'php', phtml: 'php',
  // Lua
  lua: 'lua',
  // Perl
  pl: 'perl', pm: 'perl',
  // R
  r: 'r',
  // Dart
  dart: 'dart',
  // Elixir/Erlang
  ex: 'elixir', exs: 'elixir', erl: 'erlang',
  // Haskell
  hs: 'haskell', lhs: 'haskell',
  // OCaml/F#
  ml: 'ocaml', mli: 'ocaml', fs: 'fsharp', fsx: 'fsharp',
  // Clojure
  clj: 'clojure', cljs: 'clojure', cljc: 'clojure', edn: 'clojure',
  // Lisp/Scheme
  lisp: 'lisp', scm: 'scheme', rkt: 'scheme',
  // Web
  html: 'html', htm: 'html', xhtml: 'html',
  css: 'css', scss: 'scss', sass: 'sass', less: 'less',
  // Data formats
  xml: 'xml', svg: 'svg',
  json: 'json', json5: 'json5',
  yaml: 'yaml', yml: 'yaml',
  toml: 'toml',
  // Markdown
  md: 'markdown', mdx: 'markdown',
  // SQL
  sql: 'sql', mysql: 'sql', pgsql: 'sql',
  // GraphQL
  graphql: 'graphql', gql: 'graphql',
  // Shell
  sh: 'bash', bash: 'bash', zsh: 'bash', fish: 'bash',
  ps1: 'powershell', psm1: 'powershell',
  bat: 'batch', cmd: 'batch',
  // Docker/DevOps
  dockerfile: 'docker',
  // Config files
  nginx: 'nginx', apache: 'apacheconf',
  ini: 'ini', cfg: 'ini', conf: 'ini',
  env: 'bash',
  // Template languages
  vue: 'markup',
  svelte: 'markup',
  ejs: 'ejs',
  pug: 'pug', jade: 'pug',
  // Assembly
  asm: 'nasm', s: 'nasm',
  // Other
  diff: 'diff', patch: 'diff',
  makefile: 'makefile', mk: 'makefile',
  cmake: 'cmake',
  tex: 'latex', latex: 'latex',
  proto: 'protobuf',
  wasm: 'wasm', wat: 'wasm',
};

// 自定义主题 - 基于 oneDark 但调整了一些颜色以匹配项目风格
const customTheme = {
  ...oneDark,
  'pre[class*="language-"]': {
    ...oneDark['pre[class*="language-"]'],
    margin: 0,
    padding: '16px',
    background: '#1a1b26',
    fontSize: '13px',
    lineHeight: '1.6',
    fontFamily: "'JetBrains Mono', 'Fira Code', 'SF Mono', Monaco, 'Cascadia Code', Consolas, monospace",
  },
  'code[class*="language-"]': {
    ...oneDark['code[class*="language-"]'],
    background: 'transparent',
    fontSize: '13px',
    lineHeight: '1.6',
    fontFamily: "'JetBrains Mono', 'Fira Code', 'SF Mono', Monaco, 'Cascadia Code', Consolas, monospace",
  },
};

export function CodePreview({ file, extension }: CodePreviewProps) {
  const [content, setContent] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const language = extensionToLanguage[extension.toLowerCase()] || 'text';

  useEffect(() => {
    const fetchContent = async () => {
      try {
        setIsLoading(true);
        const response = await fetch(file.url);
        if (!response.ok) throw new Error('加载失败');
        const text = await response.text();
        setContent(text);
        setError(null);
      } catch {
        setError('代码加载失败');
      } finally {
        setIsLoading(false);
      }
    };

    fetchContent();
  }, [file.url]);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // 复制失败
    }
  }, [content]);

  const lineCount = content.split('\n').length;

  return (
    <div className="preview-code">
      {isLoading && (
        <div className="preview-loading">
          <div className="preview-loading__spinner" />
          <span>加载中...</span>
        </div>
      )}

      {error && (
        <div className="preview-error">
          <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" strokeWidth="1.5">
            <polyline points="16 18 22 12 16 6" />
            <polyline points="8 6 2 12 8 18" />
          </svg>
          <span>{error}</span>
        </div>
      )}

      {!isLoading && !error && (
        <>
          {/* 头部信息 */}
          <div className="preview-code__header">
            <span className="preview-code__language">{language.toUpperCase()}</span>
            <span className="preview-code__lines">{lineCount} 行</span>
            <button
              className="preview-code__copy"
              onClick={handleCopy}
              title={copied ? '已复制' : '复制代码'}
            >
              {copied ? <Check size={16} /> : <Copy size={16} />}
              <span>{copied ? '已复制' : '复制'}</span>
            </button>
          </div>

          {/* 代码内容 */}
          <div className="preview-code__content preview-code__content--syntax">
            <SyntaxHighlighter
              language={language}
              style={customTheme}
              showLineNumbers
              lineNumberStyle={{
                minWidth: '3em',
                paddingRight: '1em',
                color: '#4a4f69',
                textAlign: 'right',
                userSelect: 'none',
                borderRight: '1px solid #2d2f3d',
                marginRight: '1em',
              }}
              customStyle={{
                margin: 0,
                borderRadius: 0,
                height: '100%',
                overflow: 'auto',
              }}
              codeTagProps={{
                style: {
                  fontFamily: "'JetBrains Mono', 'Fira Code', 'SF Mono', Monaco, 'Cascadia Code', Consolas, monospace",
                }
              }}
            >
              {content}
            </SyntaxHighlighter>
          </div>
        </>
      )}
    </div>
  );
}
