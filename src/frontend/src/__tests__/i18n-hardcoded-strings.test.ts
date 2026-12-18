import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { vi, en } from '@/lib/i18n/messages';

/**
 * Guards the "100% Vietnamese / 100% English" rule: user-visible text must come from the dictionaries
 * (src/lib/i18n/messages), never from literals in components. The scan parses every source file and flags
 *  - any literal containing Vietnamese letters (diacritics / đ), and
 *  - any English-looking JSX text or user-facing attribute (placeholder, title, aria-label, alt, ...).
 */
const SRC = path.resolve(import.meta.dirname, '..');
const SKIP_DIRS = new Set(['__tests__', 'messages']);
/** Mock backend (Next route handlers answer as the server would) and its fixtures are data, not UI. */
const SKIP_PATHS = [/[\\/]app[\\/]api[\\/]/, /[\\/]lib[\\/]auth[\\/]mock-/, /[\\/]lib[\\/]api-explorer[\\/]features[\\/]/, /[\\/]lib[\\/]api-explorer[\\/](examples|status-examples|data)\.ts$/];
const SKIP_FILES = /(\.d\.ts|\.test\.tsx?)$/;
const VI_CHARS = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
const TEXT_ATTRS = new Set(['placeholder', 'title', 'aria-label', 'aria-description', 'alt', 'label', 'aria-placeholder', 'aria-roledescription', 'aria-valuetext']);
const WORDS = /[A-Za-z]{2,}/;

/** Literals allowed to stay as they are (technical tokens, proper nouns). Keep this list short. */
const ALLOWED = new Set<string>(['LabelX', 'CVAT', 'API', 'JSON', 'YAML', 'GPU', 'VLM', 'SHA-256', 'Lý do / bằng chứng:', 'Bình Hồ', 'An Nguyễn', 'Chi Lâm', 'OpenAPI', 'Swagger']);

/**
 * Product vocabulary the design keeps in English in both languages (docs/design glossary): a text made only of these
 * words (plus ids, '#', '·', ':') is a label of a domain concept, not a sentence in the wrong language.
 */
const PRODUCT_TERMS = new Set(['snapshot', 'dataset', 'frame', 'guideline', 'engine', 'rule', 'rules', 'task', 'job', 'run', 'quality', 'control',
  'coverage', 'taxonomy', 'revision', 'checksum', 'seed', 'reviewer', 'precision', 'recall', 'benchmark', 'leakage', 'score', 'reference',
  'issue', 'model', 'detector', 'version', 'id', 'url', 'api', 'key', 'base', 'shard', 'params', 'google', 'gemini', 'dashscope',
  'international', 'china', 'us', 'qwen', 'qc', 'gpu', 'worker', 'iou', 'vlm', 'cvat', 'sha', 'analysis', 'configuration', 'execution', 'history', 'summary', 'home', 'gate', 'report', 'candidate', 'annotation',
  'project', 'hash', 'drift', 'service', 'token', 'case', 'rw', 'qc']);
const isProductLabel = (text: string) => {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  return words.every(w => PRODUCT_TERMS.has(w));
};
const isUrl = (text: string) => /^https?:\/\//.test(text.trim());

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (!SKIP_DIRS.has(entry.name)) walk(full, out); }
    else if (/\.tsx?$/.test(entry.name) && !SKIP_FILES.test(entry.name) && !SKIP_PATHS.some(re => re.test(full))) out.push(full);
  }
  return out;
}

function scan(file: string): string[] {
  const text = fs.readFileSync(file, 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: string[] = [];
  const report = (node: ts.Node, value: string, why: string) => {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart());
    found.push(`${path.relative(SRC, file)}:${line + 1} [${why}] ${JSON.stringify(value.trim().slice(0, 80))}`);
  };
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node)
      || ts.isTemplateMiddle(node) || ts.isTemplateTail(node) || ts.isJsxText(node)) {
      const value = node.text ?? '';
      const trimmed = value.trim();
      if (trimmed && !ALLOWED.has(trimmed)) {
        if (VI_CHARS.test(value)) report(node, value, 'vietnamese');
        else if (ts.isJsxText(node) && WORDS.test(trimmed) && !isProductLabel(trimmed) && /[A-Za-z]{2,}/.test(trimmed.replace(/[{}()\d\s.,:;|/·•–—-]/g, ''))) report(node, value, 'jsx-text');
      }
    }
    if (ts.isJsxAttribute(node) && node.initializer && ts.isStringLiteral(node.initializer)
      && TEXT_ATTRS.has(node.name.getText()) && WORDS.test(node.initializer.text) && !ALLOWED.has(node.initializer.text)
      && !isProductLabel(node.initializer.text) && !isUrl(node.initializer.text)) {
      report(node, node.initializer.text, `attr ${node.name.getText()}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe('i18n: no hard-coded user-facing strings outside the dictionaries', () => {
  it('finds no Vietnamese letters or English UI text in source literals', () => {
    const problems = walk(SRC).flatMap(scan);
    expect(problems, `\n${problems.join('\n')}\n`).toEqual([]);
  });
});

describe('i18n: dictionaries', () => {
  it('English and Vietnamese define the same keys, all non-empty', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(vi).sort());
    for (const [key, value] of Object.entries(en)) expect(value.trim(), key).not.toBe('');
    for (const [key, value] of Object.entries(vi)) expect(value.trim(), key).not.toBe('');
  });

  it('uses the same {placeholders} in both languages', () => {
    const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
    for (const key of Object.keys(vi) as (keyof typeof vi)[]) {
      const isCount = /\.(one|other)$/.test(key);
      const a = names(vi[key]); const b = names(en[key]);
      if (isCount) continue; // plural forms may omit {count}
      expect(b, key).toEqual(a);
    }
  });

  it('English text contains no Vietnamese letters (product terms aside)', () => {
    const leaks = Object.entries(en).filter(([key, value]) => VI_CHARS.test(value) && key !== 'common.language.vi');
    expect(leaks.map(([k, v]) => `${k}: ${v}`)).toEqual([]);
  });

  it('Vietnamese text contains no whole English sentences', () => {
    // Heuristic: a Vietnamese string with no Vietnamese letter but a common English function word and >= 4 words.
    const EN_WORDS = /\b(the|and|please|failed|error|loading|select|click|your|with|not|no|from|this|that|are|is)\b/i;
    const leaks = Object.entries(vi).filter(([, value]) => !VI_CHARS.test(value) && value.split(/\s+/).length >= 4 && EN_WORDS.test(value));
    expect(leaks.map(([k, v]) => `${k}: ${v}`)).toEqual([]);
  });
});
