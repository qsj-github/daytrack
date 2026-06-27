import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { BlockEditor } from '../BlockEditor';

vi.mock('@blocknote/react', () => ({
  useCreateBlockNote: () => ({ document: [] }),
}));

vi.mock('@blocknote/mantine', () => ({
  BlockNoteView: ({ editable }: { editable?: boolean }) => (
    <div data-testid="blocknote-view" data-editable={editable} />
  ),
}));

describe('BlockEditor', () => {
  it('should render with editable mode', () => {
    render(
      <MemoryRouter>
        <BlockEditor content={[]} onChange={() => {}} editable={true} />
      </MemoryRouter>
    );
    expect(screen.getByTestId('blocknote-view')).toHaveAttribute('data-editable', 'true');
  });

  it('should render with read-only mode', () => {
    render(
      <MemoryRouter>
        <BlockEditor content={[]} onChange={() => {}} editable={false} />
      </MemoryRouter>
    );
    expect(screen.getByTestId('blocknote-view')).toHaveAttribute('data-editable', 'false');
  });
});
