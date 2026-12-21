/** 保留排版原文，按英文键盘可输入的等价字符判定。 */
export function typingChar(char: string) {
  if (/^[“”„‟＂]$/.test(char)) return '"';
  if (/^[‘’‚‛ʼ＇]$/.test(char)) return "'";
  if (/^[−‐‑‒–—―]$/.test(char)) return '-';
  if (/^\s$/.test(char)) return ' ';
  if (char === '…') return '.';
  return char.normalize('NFKC').toLowerCase();
}

export function matches(input: string, expected: string) {
  return typingChar(input) === typingChar(expected);
}
