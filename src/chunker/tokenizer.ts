import {
  countTokens as countCl100k,
  isWithinTokenLimit as withinLimitCl100k,
} from 'gpt-tokenizer/encoding/cl100k_base';

export function countTokens(text: string): number {
  return countCl100k(text);
}

export function isWithinTokenLimit(text: string, limit: number): boolean {
  return withinLimitCl100k(text, limit) !== false;
}
