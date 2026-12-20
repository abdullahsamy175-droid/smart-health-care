import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { createCache } from '../../lib/apollo';
import { normalizeCode } from '../../pharmacy/documents';
import { resetSession } from '../../test/auth';
import { ALI_CODE, aliAtCounter, dispenseMock, lookupMock, notFoundMock, registerMock, YOUSSEF_CODE, youssefAtCounter } from '../../test/pharmacy';
import { DispensePage } from './DispensePage';
import { HistoryPage } from './HistoryPage';

function show(page: ReactNode, mocks: MockLink.MockedResponse[]) {
  return render(
    <MockedProvider mocks={mocks} cache={createCache()}>
      <MemoryRouter>
        <main>{page}</main>
      </MemoryRouter>
    </MockedProvider>,
  );
}

async function noAxeViolations(container: HTMLElement) {
  const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

function lookUp(code: string) {
  fireEvent.change(screen.getByLabelText(/^Prescription code/), { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: 'Find' }));
}

afterEach(resetSession);

describe('normalizeCode', () => {
  it('reads codes the way the server does', () => {
    expect(normalizeCode('rx 7k2m 9qxd 4htw')).toBe('RX-7K2M-9QXD-4HTW');
    expect(normalizeCode('7K2M-9QXD-4HTW')).toBe('RX-7K2M-9QXD-4HTW');
    expect(normalizeCode('RX-1O2L-I000-0000')).toBe('RX-1021-1000-0000');
    expect(normalizeCode('RX-7K2M-9QXD')).toBeNull();
    expect(normalizeCode('RX-7K2M-9QXD-4HTU')).toBeNull(); // U is not used in codes
  });
});

describe('DispensePage', () => {
  it('shows the patient to check, what was given before, and gives the rest', async () => {
    const { container } = show(<DispensePage />, [
      lookupMock(YOUSSEF_CODE, youssefAtCounter()),
      dispenseMock(YOUSSEF_CODE, [{ prescriptionItemId: 'item-atorvastatin', quantity: 30 }], null, youssefAtCounter(30)),
    ]);
    // Typed loosely, as read off a phone.
    lookUp('rx 7k2m 9qxd 4htw');
    expect(await screen.findByText('Youssef Adel')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Prescription code/)).toHaveValue(YOUSSEF_CODE);
    expect(screen.getByText('Male · 41 years')).toBeInTheDocument();
    expect(screen.getByText('Partly dispensed')).toBeInTheDocument();
    expect(screen.getAllByText('All given')).toHaveLength(2);
    expect(screen.getByText('Atorvastatin out of stock; patient will return.')).toBeInTheDocument();
    expect(screen.getByText(/Your pharmacy, by Omar Farouk/)).toBeInTheDocument();
    expect(screen.getByLabelText('Give now: Atorvastatin')).toHaveValue(30);
    await noAxeViolations(container);

    // Not until the patient has been checked.
    fireEvent.click(screen.getByRole('button', { name: 'Dispense all' }));
    expect(await screen.findByText('Check the patient before dispensing.')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('I’ve checked the patient’s name and age'));
    fireEvent.click(screen.getByRole('button', { name: 'Dispense all' }));
    expect(await screen.findByText('Fully dispensed. The patient has been told.')).toBeInTheDocument();
    expect(screen.getByText('Already fully dispensed')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Dispense/ })).not.toBeInTheDocument();
  });

  it('explains the counter until a code is looked up', async () => {
    const { container } = show(<DispensePage />, [lookupMock(YOUSSEF_CODE, youssefAtCounter())]);
    const steps = screen.getByRole('region', { name: 'At the counter' });
    expect(within(steps).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('1. Ask for the code'),
      expect.stringContaining('2. Check the patient'),
      expect.stringContaining('3. Give and record'),
    ]);
    expect(within(steps).getByRole('link', { name: 'See what your pharmacy has dispensed' })).toHaveAttribute('href', '/pharmacy/history');
    await noAxeViolations(container);

    lookUp(YOUSSEF_CODE);
    expect(await screen.findByText('Youssef Adel')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'At the counter' })).not.toBeInTheDocument();
  });

  it('checks the code before looking it up, and says when no prescription has it', async () => {
    show(<DispensePage />, [notFoundMock('RX-AAAA-BBBB-CCCC')]);
    lookUp('RX-12');
    expect(await screen.findByText(/A code is RX followed by 12 letters and numbers/)).toBeInTheDocument();
    lookUp('rx-aaaa-bbbb-cccc');
    expect(await screen.findByText('No prescription with this code')).toBeInTheDocument();
  });

  it('puts an allergy first, asks the pharmacist to confirm it, and dispenses part', async () => {
    const { container } = show(<DispensePage />, [
      lookupMock(ALI_CODE, aliAtCounter()),
      dispenseMock(ALI_CODE, [{ prescriptionItemId: 'item-aspirin', quantity: 10 }], 'Rest next week', aliAtCounter(10)),
    ]);
    lookUp(ALI_CODE);
    expect(await screen.findByText('Allergy: Acetylsalicylic acid (life-threatening)')).toBeInTheDocument();
    await noAxeViolations(container);

    const give = screen.getByLabelText('Give now: Acetylsalicylic acid');
    fireEvent.change(give, { target: { value: '31' } });
    fireEvent.click(screen.getByLabelText('I’ve checked the patient’s name and age'));
    fireEvent.click(screen.getByRole('button', { name: 'Dispense these' }));
    expect(await screen.findByText('Only 30 left to give.')).toBeInTheDocument();
    expect(screen.getByText('Confirm you’ve checked the allergy.')).toBeInTheDocument();

    fireEvent.change(give, { target: { value: '10' } });
    fireEvent.click(screen.getByLabelText('I’ve checked the allergy with the patient or the prescriber'));
    fireEvent.change(screen.getByLabelText(/^Notes/), { target: { value: 'Rest next week' } });
    fireEvent.click(screen.getByRole('button', { name: 'Dispense these' }));
    const done = await screen.findByText(/^Partly dispensed: 1 item still to give/);
    expect(done).toBeInTheDocument();
    // The form is ready for the rest, with what is left.
    expect(screen.getByLabelText('Give now: Acetylsalicylic acid')).toHaveValue(20);
    expect(screen.getByLabelText('I’ve checked the patient’s name and age')).not.toBeChecked();
  });

  it('refuses a prescription whose signature no longer matches', async () => {
    show(<DispensePage />, [lookupMock(YOUSSEF_CODE, { ...youssefAtCounter(), signatureValid: false })]);
    lookUp(YOUSSEF_CODE);
    expect(await screen.findByText('Do not dispense: this prescription failed its authenticity check')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Dispense/ })).not.toBeInTheDocument();
  });
});

describe('HistoryPage', () => {
  it('lists what the pharmacy dispensed', async () => {
    const { container } = show(<HistoryPage />, [registerMock()]);
    const row = (await screen.findByText('Youssef Adel')).closest('tr')!;
    expect(within(row).getByText('Metformin 500 mg × 60')).toBeInTheDocument();
    expect(within(row).getByText('Partly dispensed')).toBeInTheDocument();
    expect(within(row).getByText(YOUSSEF_CODE)).toBeInTheDocument();
    await noAxeViolations(container);
  });
});
