/** 将 passage 按 \n\n 切分为段落；passageHtml 按 <p> 或 <br/><br/> 切分 */
export function splitParagraphs(passage: string, passageHtml?: string): string[] {
  if (passageHtml) {
    const pTags = passageHtml.match(/<p[^>]*>[\s\S]*?<\/p>/gi);
    const byBr = passageHtml.split(/<br\s*\/?\s*>\s*<br\s*\/?\s*>/i);
    // pTags 多块时优先；仅单块时回退到 <br><br> 分隔，避免吞掉块内分段
    if (pTags && pTags.length > 1) return pTags;
    if (byBr.length > 1) return byBr;
    if (pTags && pTags.length > 0) return pTags;
  }
  return passage.split(/\r?\n\r?\n+/).map(s => s.trim()).filter(Boolean);
}
