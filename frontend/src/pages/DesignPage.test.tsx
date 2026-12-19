import { render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { DesignPage } from './DesignPage';

describe('Design system page', () => {
  it('has no automatically detectable accessibility problems', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/design']}>
        <DesignPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Design system' })).toBeInTheDocument();
    // jsdom applies no CSS, so two rules can't be judged here:
    // - colour contrast is checked from the tokens instead (src/ui/contrast.test.ts);
    // - the top-bar and bottom-bar navigations share a name, but CSS shows only one at a time,
    //   which jsdom can't see (checked in a real browser).
    const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false }, 'landmark-unique': { enabled: false } } });
    expect(result.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
  });
});
