/**
 * 解析选择题选项文本的 "A. xxx" / "A、xxx" / "A）xxx" 前缀。
 * 替代此前的 opt.charAt(0) + opt.substring(2) 硬编码——
 * 旧写法假定前缀恒为 2 字符，遇到全角顿号/括号等变体时会剥错或残留分隔符。
 */
export function parseOptionLabel(opt: string): { letter: string; text: string } {
  const m = opt.match(/^\s*([A-Z])\s*[.、．)）]\s*/);
  if (m && m[1] && m[0]) {
    return { letter: m[1], text: opt.slice(m[0].length) };
  }
  // 无标准前缀时退回旧行为：首字符作字母，文本去掉首字符后的前缀残余
  return { letter: opt.charAt(0).toUpperCase(), text: opt.replace(/^\s*[A-Z]\s*/, '') };
}
