import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AccessSummary } from './AccessSummary';
import { Alert } from './Alert';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { TextField } from './Field';
import { NationalId } from './NationalId';
import { DataTable } from './Table';
import { Tabs } from './Tabs';

describe('NationalId', () => {
  it('decodes a full ID into its parts', () => {
    // Synthetic: century 2 (1900s), born 1990-03-14, governorate 01 (Cairo), serial 012, sex 2 (female), check 7
    render(<NationalId value="29003140101227" />);
    expect(screen.getByText('National ID 2 9 0 0 3 1 4 0 1 0 1 2 2 7')).toHaveClass('sr-only');
    for (const text of ['1900s', 'Mar 14, 1990', 'Cairo', 'Female']) expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('explains only the digits it shows, never rebuilding hidden ones', () => {
    render(<NationalId value="**********0127" />);
    expect(screen.getByText('National ID ending in 0127')).toBeInTheDocument();
    expect(screen.getByText('Female')).toBeInTheDocument(); // from the visible sex digit
    for (const hidden of ['1900s', 'Mar 14, 1990', 'Cairo']) expect(screen.queryByText(hidden)).not.toBeInTheDocument();
  });

  it('does not explain an impossible birth date', () => {
    render(<NationalId value="29002310101227" />); // 31 February
    expect(screen.getByText('1900s')).toBeInTheDocument();
    expect(screen.queryByText(/1990/)).not.toBeInTheDocument();
  });
});

describe('AccessSummary', () => {
  it('says who shared, until when, and what is not shared', () => {
    const { rerender } = render(<AccessSummary patientName="Sara Ali" notShared={['Visits', 'Lab results', 'Files']} />);
    expect(screen.getByText('Shared with you by Sara Ali, no end date')).toBeInTheDocument();
    expect(screen.getByText('Not shared: Visits, Lab results, and Files')).toBeInTheDocument();
    rerender(<AccessSummary patientName="Sara Ali" until="2027-01-31T00:00:00Z" />);
    expect(screen.getByText('Shared with you by Sara Ali until Jan 31, 2027')).toBeInTheDocument();
    expect(screen.queryByText(/Not shared/)).not.toBeInTheDocument();
  });
});

describe('Alert', () => {
  it('says its tone in words, not only colour', () => {
    render(<Alert tone="critical" title="Severe allergy: Amoxicillin" />);
    expect(screen.getByText('Critical:')).toHaveClass('sr-only');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument(); // part of the page, not announced
  });

  it('announces results when asked', () => {
    render(<Alert tone="success" title="Prescription dispensed" announce />);
    expect(screen.getByRole('status')).toHaveTextContent('Done: Prescription dispensed');
  });
});

describe('TextField', () => {
  it('links its label, hint and error, and marks optional fields', () => {
    render(
      <>
        <TextField label="Prescription code" hint="On the patient’s slip" error="No prescription has this code." />
        <TextField label="Phone" optional />
      </>,
    );
    const code = screen.getByRole('textbox', { name: 'Prescription code' });
    expect(code).toBeRequired();
    expect(code).toHaveAttribute('aria-invalid', 'true');
    expect(code).toHaveAccessibleDescription('On the patient’s slip No prescription has this code.');
    expect(screen.getByRole('textbox', { name: 'Phone Optional' })).not.toBeRequired();
  });
});

describe('Button', () => {
  it('blocks clicks while loading', async () => {
    const onClick = vi.fn();
    render(<Button loading onClick={onClick}>Save</Button>);
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('DataTable', () => {
  const rows = [
    { id: 'a', name: 'Salbutamol', issued: '2026-08-21' },
    { id: 'b', name: 'Paracetamol', issued: '2026-12-10' },
  ];
  const columns = [
    { key: 'name', header: 'Medicine', cell: (r: (typeof rows)[0]) => r.name, sortValue: (r: (typeof rows)[0]) => r.name },
    { key: 'issued', header: 'Issued', cell: (r: (typeof rows)[0]) => r.issued },
  ];

  it('sorts by a column and reports it to assistive technology', async () => {
    render(<DataTable caption="Prescriptions" rows={rows} rowKey={(r) => r.id} columns={columns} />);
    const header = screen.getByRole('columnheader', { name: /Medicine/ });
    expect(header).toHaveAttribute('aria-sort', 'none');
    await userEvent.click(within(header).getByRole('button'));
    expect(header).toHaveAttribute('aria-sort', 'ascending');
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('Paracetamol');
    await userEvent.click(within(header).getByRole('button'));
    expect(header).toHaveAttribute('aria-sort', 'descending');
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('Salbutamol');
    expect(screen.getByRole('columnheader', { name: 'Issued' })).not.toHaveAttribute('aria-sort');
  });

  it('stacks rows on phones, with the chosen column as each item’s title', () => {
    const matchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    try {
      render(<DataTable caption="Prescriptions" rows={rows} rowKey={(r) => r.id} columns={columns} stackTitle="name" />);
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
      const list = screen.getByRole('list', { name: 'Prescriptions' });
      expect(within(list).getAllByRole('listitem')).toHaveLength(2);
      expect(within(list).getAllByRole('term').map((dt) => dt.textContent)).toEqual(['Issued', 'Issued']);
    } finally {
      window.matchMedia = matchMedia;
    }
  });

  it('has empty and loading states', () => {
    const { rerender } = render(<DataTable caption="Labs" rows={[]} rowKey={(r: (typeof rows)[0]) => r.id} columns={columns} emptyMessage="No lab results yet." />);
    expect(screen.getByText('No lab results yet.')).toBeInTheDocument();
    rerender(<DataTable caption="Labs" rows={[]} rowKey={(r: (typeof rows)[0]) => r.id} columns={columns} loading />);
    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true');
  });
});

function TabsHarness() {
  const [value, setValue] = useState('summary');
  return (
    <Tabs
      label="Record"
      value={value}
      onChange={setValue}
      items={[
        { id: 'summary', label: 'Summary', panel: <p>Summary panel</p> },
        { id: 'rx', label: 'Prescriptions', panel: <p>Prescriptions panel</p> },
        { id: 'labs', label: 'Lab results', locked: true, panel: <p>Not shared</p> },
      ]}
    />
  );
}

describe('Tabs', () => {
  it('moves with the arrow keys and names locked sections', async () => {
    render(<TabsHarness />);
    await userEvent.click(screen.getByRole('tab', { name: 'Summary' }));
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Prescriptions' })).toHaveFocus();
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Prescriptions panel');
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'Lab results (Not shared)' })).toHaveAttribute('aria-selected', 'true');
  });

  it('follows reading direction in Arabic: the left arrow goes forward', async () => {
    render(
      <div dir="rtl">
        <TabsHarness />
      </div>,
    );
    await userEvent.click(screen.getByRole('tab', { name: 'Summary' }));
    await userEvent.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'Prescriptions' })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('Dialog', () => {
  it('opens as a labelled modal and closes on Escape', async () => {
    const onClose = vi.fn();
    const { rerender } = render(<Dialog open={false} onClose={onClose} title="Stop sharing?" description="He will no longer see your record." />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    rerender(<Dialog open onClose={onClose} title="Stop sharing?" description="He will no longer see your record." />);
    const dialog = screen.getByRole('dialog', { name: 'Stop sharing?' });
    expect(dialog).toHaveAccessibleDescription('He will no longer see your record.');
    dialog.dispatchEvent(new Event('cancel', { cancelable: true })); // what the browser fires on Escape
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
