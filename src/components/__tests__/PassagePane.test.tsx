import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PassagePane } from '../PassagePane';

describe('PassagePane', () => {
  it('renders paragraph numbers for each paragraph', () => {
    const passage = 'First paragraph here.\n\nSecond paragraph here.\n\nThird paragraph here.';
    render(<PassagePane passage={passage} section="Text 1" />);
    expect(screen.getByText('¶1')).toBeInTheDocument();
    expect(screen.getByText('¶2')).toBeInTheDocument();
    expect(screen.getByText('¶3')).toBeInTheDocument();
  });

  it('shows paragraph count in header', () => {
    const passage = 'P1\n\nP2\n\nP3';
    render(<PassagePane passage={passage} section="Text 1" />);
    expect(screen.getByText(/¶\s*3\/3/)).toBeInTheDocument();
  });

  it('highlights active paragraph number', () => {
    const passage = 'P1\n\nP2\n\nP3';
    render(<PassagePane passage={passage} section="Text 1" activeParagraph={2} />);
    const activeGutter = screen.getByText('¶2');
    expect(activeGutter.className).toContain('passage-gutter-active');
  });

  it('renders nothing when passage is null', () => {
    const { container } = render(<PassagePane passage={null} section="Text 1" />);
    expect(container.firstChild).toBeNull();
  });

  it('falls back to single paragraph when no double newline', () => {
    render(<PassagePane passage="Single block of text" section="Text 1" />);
    expect(screen.getByText('¶1')).toBeInTheDocument();
    expect(screen.getByText(/¶\s*1\/1/)).toBeInTheDocument();
  });
});
