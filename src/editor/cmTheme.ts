import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

/**
 * Restrained Graphite Mica dark theme with subtle rust accents.
 * Strictly dark-only; zero neon glare; high WCAG readability on #191a1e.
 */
export const graphiteMicaEditorTheme = EditorView.theme(
  {
    '&': {
      color: '#e6e6e8',
      backgroundColor: '#191a1e',
      height: '100%',
    },
    '.cm-scroller': {
      fontFamily: 'inherit',
      lineHeight: 'inherit',
      overflow: 'auto',
    },
    '.cm-content': {
      caretColor: '#d97757',
      padding: '14px 0 40vh 0',
      minHeight: '100%',
    },
    '.cm-line': {
      padding: '0 20px 0 14px',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: '#d97757',
      borderLeftWidth: '1.75px',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: 'rgba(217, 119, 87, 0.24)',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(255, 255, 255, 0.025)',
    },
    '.cm-gutters': {
      backgroundColor: '#16171a',
      color: '#63666f',
      border: 'none',
      borderRight: '1px solid #26282e',
      fontVariantNumeric: 'tabular-nums',
      userSelect: 'none',
    },
    '.cm-lineNumbers .cm-gutterElement': {
      padding: '0 12px 0 16px',
      minWidth: '46px',
      textAlign: 'right',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'rgba(255, 255, 255, 0.035)',
      color: '#c9cbd0',
    },
    '.cm-matchingBracket, .cm-nonmatchingBracket': {
      backgroundColor: 'rgba(217, 119, 87, 0.18)',
      outline: '1px solid rgba(217, 119, 87, 0.45)',
      borderRadius: '2px',
    },
    '.cm-searchMatch': {
      backgroundColor: 'rgba(217, 160, 91, 0.24)',
      outline: '1px solid rgba(217, 160, 91, 0.5)',
      borderRadius: '2px',
    },
    '.cm-searchMatch.cm-searchMatch-selected': {
      backgroundColor: 'rgba(217, 119, 87, 0.45)',
      outline: '1px solid #d97757',
    },
    '.cm-selectionMatch': {
      backgroundColor: 'rgba(155, 157, 163, 0.14)',
    },
    '.cm-tooltip': {
      backgroundColor: '#27282c',
      border: '1px solid #32343a',
      color: '#e6e6e8',
    },
    '.cm-panels': {
      backgroundColor: '#202124',
      color: '#e6e6e8',
    },
  },
  { dark: true }
);

export const graphiteSyntaxStyle = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword, t.modifier, t.controlKeyword], color: '#e0896b' },
  { tag: [t.string, t.special(t.string), t.inserted], color: '#9ec49b' },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: '#71757f', fontStyle: 'italic' },
  { tag: [t.number, t.integer, t.float, t.bool, t.atom], color: '#d7a97e' },
  { tag: [t.typeName, t.className, t.namespace, t.macroName], color: '#97b7d5' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: '#b9cde2' },
  { tag: [t.propertyName, t.attributeName], color: '#d2b48c' },
  { tag: [t.variableName], color: '#e4e5e8' },
  { tag: [t.operator, t.punctuation, t.separator], color: '#9b9da3' },
  { tag: [t.tagName], color: '#dc8b70' },
  { tag: [t.heading], color: '#f0f0f2', fontWeight: '600' },
  { tag: [t.strong], color: '#f0f0f2', fontWeight: '600' },
  { tag: [t.emphasis], color: '#e6e6e8', fontStyle: 'italic' },
  { tag: [t.strikethrough], color: '#9b9da3', textDecoration: 'line-through' },
  { tag: [t.link, t.url], color: '#e48a6c', textDecoration: 'underline' },
  { tag: [t.meta, t.processingInstruction], color: '#8f96a3' },
  { tag: [t.deleted, t.invalid], color: '#e06c75' },
  { tag: [t.escape, t.regexp], color: '#c8a6c9' },
]);

export const rustpadThemeExtensions: Extension[] = [
  graphiteMicaEditorTheme,
  syntaxHighlighting(graphiteSyntaxStyle),
];
