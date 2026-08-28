import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PassagePane } from '../PassagePane';

describe('PassagePane', () => {
  it('renders passage text for reading comprehension', () => {
    const passage = 'First paragraph here.\n\nSecond paragraph here.';
    render(<PassagePane passage={passage} section="Text 1" />);
    expect(screen.getByText(/First paragraph here/)).toBeInTheDocument();
    expect(screen.getByText(/Second paragraph here/)).toBeInTheDocument();
  });

  it('renders section title in header', () => {
    const passage = 'Some text';
    render(<PassagePane passage={passage} section="Reading Comprehension Part A (Text 1)" />);
    expect(screen.getByText('Reading Comprehension Part A (Text 1)')).toBeInTheDocument();
  });

  it('renders nothing when passage is null', () => {
    const { container } = render(<PassagePane passage={null} section="Text 1" />);
    expect(container.firstChild).toBeNull();
  });

  it('renders cloze blank badges for _N_ markers in cloze passage', () => {
    const passage = 'Making a nice _1_ and need to find _2_ growth.';
    const { container } = render(<PassagePane passage={passage} section="Use of English" />);
    const blanks = container.querySelectorAll('.cloze-blank');
    expect(blanks).toHaveLength(2);
    expect(blanks[0]!.textContent).toBe('1');
    expect(blanks[1]!.textContent).toBe('2');
  });

  it('renders cloze blank badges even when _N_ is followed by comma (regression)', () => {
    // 2023年 Q1/Q8/Q14 的 _N_ 后跟逗号，曾因被 renderMathHtml 误识别为 LaTeX 下标而无法渲染
    const passage = 'making a nice _1_, you need. Things changed, _8_, when. _14_, upgrades skyrocketed.';
    const { container } = render(<PassagePane passage={passage} section="Use of English" />);
    const blanks = container.querySelectorAll('.cloze-blank');
    expect(blanks).toHaveLength(3);
    expect(blanks[0]!.textContent).toBe('1');
    expect(blanks[1]!.textContent).toBe('8');
    expect(blanks[2]!.textContent).toBe('14');
  });

  it('renders all 20 cloze blanks for a full cloze passage', () => {
    const passage = Array.from({ length: 20 }, (_, i) => `text _${i + 1}_ text`).join(' ');
    const { container } = render(<PassagePane passage={passage} section="Use of English" />);
    const blanks = container.querySelectorAll('.cloze-blank');
    expect(blanks).toHaveLength(20);
    blanks.forEach((b, i) => expect(b.textContent).toBe((i + 1).toString()));
  });

  it('does not render cloze-blank for normal text without _N_ markers', () => {
    const passage = 'Normal reading passage without blanks.';
    const { container } = render(<PassagePane passage={passage} section="Text 1" />);
    expect(container.querySelector('.cloze-blank')).not.toBeInTheDocument();
  });

  it('点击完形填空徽章触发 onBlankClick 并返回题号', () => {
    const handleBlankClick = vi.fn();
    const passage = 'The quick _1_ fox jumps _2_ dog.';
    render(
      <PassagePane
        passage={passage}
        section="Use of English"
        onBlankClick={handleBlankClick}
      />
    );
    const badges = screen.getAllByText(/^(1|2)$/);
    expect(badges).toHaveLength(2);
    fireEvent.click(badges[0]!);
    expect(handleBlankClick).toHaveBeenCalledWith(1);
  });

  it('scrollToParagraphIndex 改变时滚动到对应段落', () => {
    const originalScrollIntoView = Element.prototype.scrollIntoView;
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;

    const { rerender } = render(
      <PassagePane
        passage={`First paragraph.

Second paragraph.

Third paragraph.`}
        section="Reading Comprehension Part A"
      />
    );
    expect(scrollIntoView).not.toHaveBeenCalled();

    rerender(
      <PassagePane
        passage={`First paragraph.

Second paragraph.

Third paragraph.`}
        section="Reading Comprehension Part A"
        scrollToParagraphIndex={2}
      />
    );
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });

    Element.prototype.scrollIntoView = originalScrollIntoView;
  });
});
