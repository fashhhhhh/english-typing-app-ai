import { int, normalize, validId, validTarget, validText } from './cards.ts';
import { isObject } from '../storage/schema.ts';
import { levels, type Level } from './contracts.ts';

export type Call =
  | { name: 'get_learning_history' | 'get_wrong_words'; args: { limit: number } }
  | { name: 'lookup_word' | 'get_word_mastery'; args: { words: string[] } }
  | { name: 'generate_article'; args: { selectedWords: string[]; topic: string; level: Level } }
  | { name: 'create_practice'; args: { selectedWords: string[]; count: number } }
  | { name: 'save_vocabulary'; args: { draftId: string; revision: number; operationId: string } };
export type Step = { name: Call['name']; summary: string };
export const toolNames = [
  'get_learning_history',
  'get_wrong_words',
  'lookup_word',
  'get_word_mastery',
  'generate_article',
  'create_practice',
  'save_vocabulary',
];
export function validWords(v: unknown): v is string[] {
  return (
    Array.isArray(v) &&
    v.length >= 1 &&
    v.length <= 5 &&
    v.every(validTarget) &&
    new Set(v.map(normalize)).size === v.length
  );
}
export function validCall(v: unknown): v is Call {
  if (!isObject(v) || !isObject(v.args) || Object.keys(v).length !== 2) return false;
  const a = v.args;
  const size = Object.keys(a).length;
  switch (v.name) {
    case 'get_learning_history':
    case 'get_wrong_words':
      return size === 1 && int(a.limit) && a.limit >= 1 && a.limit <= (v.name === 'get_wrong_words' ? 5 : 20);
    case 'get_word_mastery':
    case 'lookup_word':
      return size === 1 && validWords(a.words);
    case 'generate_article':
      return (
        size === 3 &&
        validWords(a.selectedWords) &&
        validText(a.topic, 80) &&
        typeof a.level === 'string' &&
        Object.prototype.hasOwnProperty.call(levels, a.level)
      );
    case 'create_practice':
      return size === 2 && validWords(a.selectedWords) && a.count === a.selectedWords.length;
    case 'save_vocabulary':
      return (
        size === 3 &&
        validId(a.draftId) &&
        int(a.revision) &&
        a.revision >= 1 &&
        a.operationId === a.draftId + '-v' + a.revision
      );
    default:
      return false;
  }
}
export function validSteps(v: unknown): v is Step[] {
  return (
    Array.isArray(v) &&
    v.length < 6 &&
    v.every(
      (s) => isObject(s) && typeof s.name === 'string' && toolNames.includes(s.name) && validText(s.summary, 1600),
    )
  );
}
