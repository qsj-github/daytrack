import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PassagePane } from '../PassagePane';

describe('PassagePane', () => {
  it('renders paragraph numbers for each paragraph (reading comprehension)', () => {
    const passage = 'First paragraph here.\n\nSecond paragraph here.\n\nThird paragraph here.';
    render(<PassagePane passage={passage} section="Text 1" />);
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('shows paragraph count in header for reading comprehension', () => {
    const passage = 'P1\n\nP2\n\nP3';
    render(<PassagePane passage={passage} section="Text 1" />);
    expect(screen.getByText(/¶\s*3\/3/)).toBeInTheDocument();
  });

  it('highlights active paragraph number', () => {
    const passage = 'P1\n\nP2\n\nP3';
    render(<PassagePane passage={passage} section="Text 1" activeParagraph={2} />);
    const activeGutter = screen.getByText('2');
    expect(activeGutter.className).toContain('passage-gutter-active');
  });

  it('renders nothing when passage is null', () => {
    const { container } = render(<PassagePane passage={null} section="Text 1" />);
    expect(container.firstChild).toBeNull();
  });

  it('falls back to single paragraph when no double newline', () => {
    render(<PassagePane passage="Single block of text" section="Text 1" />);
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText(/¶\s*1\/1/)).toBeInTheDocument();
  });

  it('renders cloze blank badges for _N_ markers in cloze passage', () => {
    const passage = 'Making a nice _1_ and need to find _2_ growth.';
    const { container } = render(<PassagePane passage={passage} section="Use of English" />);
    const blanks = container.querySelectorAll('.cloze-blank');
    expect(blanks).toHaveLength(2);
    expect(blanks[0].textContent).toBe('1');
    expect(blanks[1].textContent).toBe('2');
  });

  it('does not show paragraph count for cloze passages', () => {
    const passage = 'Cloze text with _1_ blank.';
    render(<PassagePane passage={passage} section="Use of English" />);
    expect(screen.queryByText(/¶\s*\d+\/\d+/)).not.toBeInTheDocument();
  });

  it('does not render paragraph gutter for cloze passages', () => {
    const passage = 'Cloze text with _1_ blank.';
    const { container } = render(<PassagePane passage={passage} section="Use of English" />);
    expect(container.querySelector('.passage-gutter-item')).not.toBeInTheDocument();
  });
});
