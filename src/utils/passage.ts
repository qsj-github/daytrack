/** 将 passage 按 \n\n 切分为段落；passageHtml 按 <p> 或 <br/><br/> 切分 */
export function splitParagraphs(passage: string, passageHtml?: string): string[] {
  if (passageHtml) {
    const pTags = passageHtml.match(/<p[^>]*>[\s\S]*?<\/p>/gi);
    if (pTags && pTags.length > 0) return pTags;
    const byBr = passageHtml.split(/<br\s*\/?\s*>\s*<br\s*\/?\s*>/i);
    if (byBr.length > 1) return byBr;
  }
  return passage.split(/\n\n+/).map(s => s.trim()).filter(Boolean);
}
