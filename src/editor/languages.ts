import type { Extension } from '@codemirror/state';
import { StreamLanguage } from '@codemirror/language';
import type { LanguageId, LanguageMeta } from '../types.ts';

export const LANGUAGES: LanguageMeta[] = [
  { id: 'plaintext', label: 'Plain Text', extensions: ['txt', 'text'], isCodeOrMarkup: false, allowSpellcheck: true },
  { id: 'markdown', label: 'Markdown', extensions: ['md', 'markdown', 'mdx'], isCodeOrMarkup: false, allowSpellcheck: true },
  { id: 'rust', label: 'Rust', extensions: ['rs'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'typescript', label: 'TypeScript', extensions: ['ts', 'mts', 'cts'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'tsx', label: 'TSX', extensions: ['tsx'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'javascript', label: 'JavaScript', extensions: ['js', 'mjs', 'cjs'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'jsx', label: 'JSX', extensions: ['jsx'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'python', label: 'Python', extensions: ['py', 'pyw', 'pyi'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'json', label: 'JSON', extensions: ['json', 'jsonc', 'map'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'toml', label: 'TOML', extensions: ['toml'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'yaml', label: 'YAML', extensions: ['yaml', 'yml'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'html', label: 'HTML', extensions: ['html', 'htm', 'svelte', 'vue'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'css', label: 'CSS / SCSS', extensions: ['css', 'scss', 'sass', 'less'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'sql', label: 'SQL', extensions: ['sql', 'ddl', 'dml'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'c', label: 'C', extensions: ['c', 'h'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'cpp', label: 'C++', extensions: ['cpp', 'cc', 'cxx', 'hpp', 'hh', 'hxx'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'csharp', label: 'C#', extensions: ['cs'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'go', label: 'Go', extensions: ['go'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'java', label: 'Java', extensions: ['java'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'bash', label: 'Shell / Bash', extensions: ['sh', 'bash', 'zsh', 'fish'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'powershell', label: 'PowerShell', extensions: ['ps1', 'psm1', 'psd1'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'xml', label: 'XML', extensions: ['xml', 'svg', 'xaml', 'csproj', 'plist'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'ini', label: 'INI / Properties / ENV', extensions: ['ini', 'cfg', 'conf', 'properties', 'env'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'diff', label: 'Diff / Patch', extensions: ['diff', 'patch'], isCodeOrMarkup: true, allowSpellcheck: false },
  { id: 'log', label: 'Log', extensions: ['log', 'out'], isCodeOrMarkup: false, allowSpellcheck: false },
];

const LANG_BY_ID = new Map<LanguageId, LanguageMeta>(LANGUAGES.map((l) => [l.id, l]));

export function getLanguageMeta(id: LanguageId): LanguageMeta {
  return LANG_BY_ID.get(id) ?? LANGUAGES[0];
}

export function detectLanguage(filename: string, sample = ''): LanguageId {
  const lowerName = filename.toLowerCase();

  // Special dotfiles
  if (lowerName === '.env' || lowerName.startsWith('.env.')) return 'ini';
  if (lowerName === 'cargo.lock' || lowerName === 'cargo.toml') return 'toml';
  if (lowerName === '.bashrc' || lowerName === '.zshrc' || lowerName === '.profile') return 'bash';
  if (lowerName === '.gitignore' || lowerName === '.editorconfig') return 'ini';

  const dot = lowerName.lastIndexOf('.');
  if (dot >= 0 && dot < lowerName.length - 1) {
    const ext = lowerName.slice(dot + 1);
    for (const lang of LANGUAGES) {
      if (lang.extensions.includes(ext)) return lang.id;
    }
  }

  // Lightweight first-line shebang & content sniffing for untitled/extensionless files
  const head = sample.slice(0, 400).trimStart();
  if (!head) return 'plaintext';
  if (head.startsWith('#!')) {
    const firstLine = head.split('\n', 1)[0].toLowerCase();
    if (firstLine.includes('python')) return 'python';
    if (firstLine.includes('node') || firstLine.includes('deno') || firstLine.includes('bun')) return 'javascript';
    if (firstLine.includes('bash') || firstLine.includes('sh') || firstLine.includes('zsh')) return 'bash';
    if (firstLine.includes('pwsh') || firstLine.includes('powershell')) return 'powershell';
  }
  if (head.startsWith('<?xml')) return 'xml';
  if (head.startsWith('<!doctype html') || head.startsWith('<html')) return 'html';
  if (head.startsWith('{') && (head.includes('":') || head.includes('"\n'))) return 'json';
  if (head.startsWith('diff --git') || head.startsWith('--- ')) return 'diff';
  if (/^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}/.test(head)) return 'log';
  if (/^(fn main\(|use std::|pub fn |#\[derive\()/m.test(head)) return 'rust';

  return 'plaintext';
}

/** Lightweight zero-dependency StreamLanguage highlighter for .log files */
const logLanguage = StreamLanguage.define({
  token(stream) {
    // ISO timestamp
    if (stream.sol() && stream.match(/^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?Z?/)) {
      return 'meta';
    }
    if (stream.match(/^\[?\d{2}:\d{2}:\d{2}(?:[.,]\d+)?\]?/)) {
      return 'meta';
    }
    // Severity levels
    if (stream.match(/\b(ERROR|FATAL|PANIC|CRITICAL|CRIT|FAIL(?:ED)?)\b/i)) {
      return 'invalid';
    }
    if (stream.match(/\b(WARN(?:ING)?|CAUTION|RETRY)\b/i)) {
      return 'keyword';
    }
    if (stream.match(/\b(INFO|NOTICE|OK|READY|STARTED|SUCCESS)\b/i)) {
      return 'string';
    }
    if (stream.match(/\b(DEBUG|TRACE|VERBOSE)\b/i)) {
      return 'comment';
    }
    // Strings / quoted values
    if (stream.match(/^"(?:[^"\\]|\\.)*"/)) {
      return 'string';
    }
    // Numbers / durations / status codes
    if (stream.match(/\b\d+(?:\.\d+)?(?:ms|us|ns|s|B|KB|MB|GB|%)?\b/)) {
      return 'number';
    }
    stream.next();
    return null;
  },
});

const extensionCache = new Map<LanguageId, Extension | null>();

/**
 * Truly lazy-load CodeMirror 6 language grammars on demand.
 * Startup stays lean — only the active tab's grammar is ever fetched.
 */
export async function loadLanguageExtension(id: LanguageId): Promise<Extension | null> {
  if (id === 'plaintext') return null;
  if (id === 'log') return logLanguage;
  if (extensionCache.has(id)) return extensionCache.get(id)!;

  let ext: Extension | null = null;
  try {
    switch (id) {
      case 'rust': {
        const mod = await import('@codemirror/lang-rust');
        ext = mod.rust();
        break;
      }
      case 'typescript': {
        const mod = await import('@codemirror/lang-javascript');
        ext = mod.javascript({ typescript: true });
        break;
      }
      case 'tsx': {
        const mod = await import('@codemirror/lang-javascript');
        ext = mod.javascript({ typescript: true, jsx: true });
        break;
      }
      case 'javascript': {
        const mod = await import('@codemirror/lang-javascript');
        ext = mod.javascript();
        break;
      }
      case 'jsx': {
        const mod = await import('@codemirror/lang-javascript');
        ext = mod.javascript({ jsx: true });
        break;
      }
      case 'python': {
        const mod = await import('@codemirror/lang-python');
        ext = mod.python();
        break;
      }
      case 'json': {
        const mod = await import('@codemirror/lang-json');
        ext = mod.json();
        break;
      }
      case 'yaml': {
        const mod = await import('@codemirror/lang-yaml');
        ext = mod.yaml();
        break;
      }
      case 'html': {
        const mod = await import('@codemirror/lang-html');
        ext = mod.html();
        break;
      }
      case 'css': {
        const mod = await import('@codemirror/lang-css');
        ext = mod.css();
        break;
      }
      case 'sql': {
        const mod = await import('@codemirror/lang-sql');
        ext = mod.sql();
        break;
      }
      case 'c':
      case 'cpp': {
        const mod = await import('@codemirror/lang-cpp');
        ext = mod.cpp();
        break;
      }
      case 'go': {
        const mod = await import('@codemirror/lang-go');
        ext = mod.go();
        break;
      }
      case 'java': {
        const mod = await import('@codemirror/lang-java');
        ext = mod.java();
        break;
      }
      case 'markdown': {
        const mod = await import('@codemirror/lang-markdown');
        ext = mod.markdown();
        break;
      }
      case 'xml': {
        const mod = await import('@codemirror/lang-xml');
        ext = mod.xml();
        break;
      }
      case 'toml': {
        const mod = await import('@codemirror/legacy-modes/mode/toml');
        ext = StreamLanguage.define(mod.toml);
        break;
      }
      case 'bash': {
        const mod = await import('@codemirror/legacy-modes/mode/shell');
        ext = StreamLanguage.define(mod.shell);
        break;
      }
      case 'powershell': {
        const mod = await import('@codemirror/legacy-modes/mode/powershell');
        ext = StreamLanguage.define(mod.powerShell);
        break;
      }
      case 'csharp': {
        const mod = await import('@codemirror/legacy-modes/mode/clike');
        ext = StreamLanguage.define(mod.csharp);
        break;
      }
      case 'ini': {
        const mod = await import('@codemirror/legacy-modes/mode/properties');
        ext = StreamLanguage.define(mod.properties);
        break;
      }
      case 'diff': {
        const mod = await import('@codemirror/legacy-modes/mode/diff');
        ext = StreamLanguage.define(mod.diff);
        break;
      }
      default:
        ext = null;
    }
  } catch {
    ext = null;
  }

  extensionCache.set(id, ext);
  return ext;
}
