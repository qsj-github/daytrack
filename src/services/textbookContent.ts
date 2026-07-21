export interface MinerUBlock {
  type: string;
  bbox?: number[];
  page_idx: number;
  pdfPage?: number;
  text?: string;
  text_level?: number;
  sub_type?: string;
  list_items?: string[];
  img_path?: string;
  image_caption?: string[];
  image_footnote?: string[];
  content?: string;
  table_caption?: string[];
  table_footnote?: string[];
  table_body?: string;
  text_format?: string;
  code_caption?: string[];
  code_body?: string;
  chart_caption?: string[];
  chart_footnote?: string[];
}

export interface TextbookContent {
  blocks: MinerUBlock[];
  totalPages: number;
}

interface SubjectSource {
  part1: () => Promise<{ default: unknown }>;
  part2?: () => Promise<{ default: unknown }>;
  part2PageOffset: number;
}

const SUBJECT_SOURCES: Record<string, SubjectSource> = {
  'wangdao-structures': {
    part1: () => import('@/data/questions/2026数据结构.pdf-39428177-716a-4ed2-8d87-69d9ef89ba21/c001fb57-ac04-40e7-8a6c-6dc26d7f9455_content_list.json'),
    part2: () => import('@/data/questions/2026数据结构.pdf-28109134-3f35-4c07-90ce-bb6285279b9d/8c08ca9f-3347-478e-8388-5f7f35565b23_content_list.json'),
    part2PageOffset: 200,
  },
  'wangdao-os': {
    part1: () => import('@/data/questions/2026操作系统_removed_cropped-compressed.pdf-1daa5888-e09c-43b3-b249-bf778ca8f78a/84e50faf-18a4-40ba-9577-d7b458339a81_content_list.json'),
    part2: () => import('@/data/questions/2026操作系统_removed_cropped-compressed.pdf-a5e9cbd6-05f7-4d12-aa87-c238c7b8b2e8/2d447dec-042b-444b-ad43-c765e29dde05_content_list.json'),
    part2PageOffset: 200,
  },
  'wangdao-organization': {
    part1: () => import('@/data/questions/2026计算机组成原理-.pdf-e935472b-8867-4744-bdad-52e212900220/56c1be60-841a-4b4f-95ae-21971149a559_content_list.json'),
    part2: () => import('@/data/questions/2026计算机组成原理-.pdf-27d4a108-7756-435c-aea9-4a2b910da7e8/276b4503-e9b7-40e2-96cd-96447864bf05_content_list.json'),
    part2PageOffset: 200,
  },
  'wangdao-network': {
    part1: () => import('@/data/questions/2026计算机网络-compressed_removed_cropped.pdf-086c6268-d6e8-4583-a5b5-86e6159e0dca/778ab7c9-ae8f-407f-8688-2ba7e5e773c0_content_list.json'),
    part2: () => import('@/data/questions/2026计算机网络-compressed_removed_cropped.pdf-d95c65a8-d719-4d50-846b-8e241fa6bdcd/a0856df3-4b50-4d9d-9195-e4dc438cf05a_content_list.json'),
    part2PageOffset: 200,
  },
};

const contentCache = new Map<string, TextbookContent>();

function isHeading(b: MinerUBlock): boolean {
  if (b.type === 'header') return true;
  if (b.type === 'text' && b.text_level && b.text_level <= 2) return true;
  return false;
}

function mergeBlocks(
  part1Blocks: MinerUBlock[],
  part2Blocks: MinerUBlock[] | undefined,
  part2Offset: number,
): MinerUBlock[] {
  const adjusted1 = part1Blocks.map(b => ({ ...b, pdfPage: b.page_idx + 1 }));

  if (!part2Blocks || part2Blocks.length === 0) {
    return adjusted1;
  }

  const lastCh1Match = [...adjusted1].reverse().find(b =>
    isHeading(b) && b.text && /^第\d+章/.test(b.text)
  );
  const lastChapterNum = lastCh1Match
    ? parseInt((lastCh1Match.text || '').match(/^第(\d+)章/)?.[1] || '0', 10)
    : 0;

  let startIdx = 0;
  if (lastChapterNum > 0) {
    const nextChapterPattern = new RegExp(`^第${lastChapterNum + 1}章`);
    const foundStart = part2Blocks.findIndex(b =>
      isHeading(b) && b.text && nextChapterPattern.test(b.text)
    );
    if (foundStart > 0) {
      startIdx = foundStart;
    }
  }

  const adjusted2 = part2Blocks.slice(startIdx).map(b => ({
    ...b,
    pdfPage: b.page_idx + part2Offset + 1,
  }));

  return [...adjusted1, ...adjusted2];
}

export async function loadTextbookContent(subject: string): Promise<TextbookContent> {
  if (contentCache.has(subject)) {
    return contentCache.get(subject)!;
  }

  const source = SUBJECT_SOURCES[subject];
  if (!source) {
    throw new Error(`Unknown subject: ${subject}`);
  }

  const [part1Module, part2Module] = await Promise.all([
    source.part1(),
    source.part2 ? source.part2().catch(() => null) : Promise.resolve(null),
  ]);

  const part1Blocks = part1Module.default as MinerUBlock[];
  const part2Blocks = part2Module?.default as MinerUBlock[] | undefined;

  const blocks = mergeBlocks(part1Blocks, part2Blocks, source.part2PageOffset);

  const maxPage = blocks.reduce((m, b) => Math.max(m, b.pdfPage || 0), 1);
  const content: TextbookContent = { blocks, totalPages: maxPage };

  contentCache.set(subject, content);
  return content;
}

export function findBlockIndexForPage(blocks: MinerUBlock[], pdfPage: number): number {
  if (blocks.length === 0) return -1;
  const idx = blocks.findIndex(b => (b.pdfPage || 0) >= pdfPage);
  return idx >= 0 ? idx : blocks.length - 1;
}

export function parseSectionNumber(sectionId: string): string | null {
  const m = sectionId.match(/(\d+\.\d+)/);
  return m ? m[1] : null;
}

export function findBlockIndexForSection(blocks: MinerUBlock[], sectionId: string): number {
  const sectionNum = parseSectionNumber(sectionId);
  if (!sectionNum) return -1;

  const escaped = sectionNum.replace('.', '\\.');
  const patterns = [
    new RegExp(`^${escaped}\\s+`),
    new RegExp(`^${escaped}\\t`),
    new RegExp(`^${escaped}[\\s\\u3000]`),
  ];

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (!b.text) continue;
    const isSectionHeading =
      (b.type === 'text' && b.text_level && b.text_level >= 2) ||
      b.type === 'header';
    if (!isSectionHeading) continue;
    const text = b.text.trim();
    for (const p of patterns) {
      if (p.test(text)) return i;
    }
  }
  return -1;
}

export function isSectionHeadingBlock(block: MinerUBlock): string | null {
  if (!block.text) return null;
  const text = block.text.trim();
  const m = text.match(/^(\d+\.\d+)\s/);
  if (!m) return null;
  const matchedNum = m[1];
  if (matchedNum.split('.').length > 2) return null;
  const isHeading =
    block.type === 'header' ||
    (block.type === 'text' && block.text_level && block.text_level >= 2 && block.text_level <= 5);
  return isHeading ? matchedNum : null;
}

export function isSubsectionHeadingBlock(block: MinerUBlock): string | null {
  if (!block.text) return null;
  const text = block.text.trim();
  const m = text.match(/^(\d+\.\d+\.\d+)\s/);
  if (!m) return null;
  const isHeading =
    block.type === 'header' ||
    (block.type === 'text' && block.text_level && block.text_level >= 2 && block.text_level <= 5);
  return isHeading ? m[1] : null;
}

export function isChapterHeadingBlock(block: MinerUBlock): string | null {
  if (!block.text) return null;
  const text = block.text.trim();
  const m = text.match(/^第(\d+)章/);
  if (!m) return null;
  const isHeading =
    block.type === 'header' ||
    (block.type === 'text' && block.text_level && block.text_level <= 2);
  return isHeading ? m[1] : null;
}
