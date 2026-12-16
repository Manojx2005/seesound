// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { InstrumentList } from '../src/components/Instruments.jsx';

afterEach(cleanup);

describe('InstrumentList', () => {
  it('keeps four rows whether no instrument or several are heard', () => {
    const { container, rerender } = render(<InstrumentList instruments={null} />);
    expect(container.querySelectorAll('li')).toHaveLength(4);
    expect(screen.getByText(/appear a few seconds/i)).toBeTruthy();
    rerender(<InstrumentList instruments={[{ id: 'guitar', score: .6 }, { id: 'voice', score: .4 }]} />);
    expect(container.querySelectorAll('li')).toHaveLength(4);
    expect(screen.getByText('Guitar')).toBeTruthy();
    expect(screen.getByText('Voice')).toBeTruthy();
  });

  it('says when the model runs but nothing stands out', () => {
    render(<InstrumentList instruments={[]} />);
    expect(screen.getByText(/No instrument stands out/i)).toBeTruthy();
  });
});
