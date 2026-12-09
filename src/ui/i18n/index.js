// A tiny translation layer. English strings are the source of truth and the fallback;
// Japanese is the default for people opening the app. The choice is remembered.
import { useSyncExternalStore } from 'react';
import { EN } from './en.js';
import { JA } from './ja.js';

export const LANGS = Object.freeze({ ja: '日本語', en: 'English' });
export const DEFAULT_LANG = 'ja';
const STORAGE_KEY = 'seesound.lang';
const DICTIONARIES = { ja: JA, en: EN };
const listeners = new Set();

function readStored() {
  try {
    const stored = globalThis.window?.localStorage?.getItem(STORAGE_KEY);
    return Object.hasOwn(LANGS, stored ?? '') ? stored : null;
  } catch {
    return null; // storage may be blocked
  }
}

let current = readStored() ?? DEFAULT_LANG;

function syncDocument() {
  if (globalThis.document?.documentElement) globalThis.document.documentElement.lang = current;
}
syncDocument();

export const getLang = () => current;

export function setLang(lang) {
  if (!Object.hasOwn(LANGS, lang) || lang === current) return;
  current = lang;
  try { globalThis.window?.localStorage?.setItem(STORAGE_KEY, lang); } catch { /* storage may be blocked */ }
  syncDocument();
  for (const listener of listeners) listener();
}

export function subscribeLang(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Re-renders the calling component when the language changes. */
export const useLang = () => useSyncExternalStore(subscribeLang, getLang, getLang);

const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));

/** The text for key in the current language, with {placeholders} filled from vars. */
export function t(key, vars = {}) {
  const text = DICTIONARIES[current][key] ?? EN[key];
  if (text === undefined) return key;
  return typeof text === 'function' ? text(vars) : fill(text, vars);
}

/** Looks up a word in a { en: ja } map when Japanese is on; otherwise returns it unchanged. */
export function translateWord(word, map) {
  if (current === 'en' || word == null) return word;
  return map[word] ?? word;
}
