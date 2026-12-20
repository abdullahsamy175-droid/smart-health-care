import { fireEvent, render, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { RecordCategory } from '../gql/graphql';
import { SECTIONS } from '../patient/sections';
import { PAGE_SIZE, SharedPatientsList, type SharedPatient } from './SharedPatientsList';

const ALL = SECTIONS;
const FOR_KARIM: RecordCategory[] = ['demographics', 'diagnoses', 'prescriptions', 'allergies', 'chronic_conditions'];

/** The first 23 test patients who share with Dr Karim (docs/TEST_PATIENTS.md), as the dev database has them. */
const PEOPLE: Array<[string, RecordCategory[]]> = [
  ['Aya Abdelrahman', ALL],
  ['Mohamed Youssef', ALL],
  ['Habiba Badawy', ALL],
  ['Khaled Rizk', FOR_KARIM],
  ['Hassan Saeed', ALL],
  ['Amr Morsy', FOR_KARIM],
  ['Dina Zidan', ALL],
  ['Tamer Gaber', ALL],
  ['Reem Mansour', ALL],
  ['Hany Soliman', FOR_KARIM],
  ['Walid Fahmy', ALL],
  ['Ayman Hegazy', FOR_KARIM],
  ['Esraa Helmy', ALL],
  ['Ziad Fouad', ALL],
  ['Doaa Shoukry', ALL],
  ['Yehia Abdelrahman', FOR_KARIM],
  ['Bassem Kamel', ALL],
  ['Ramy Emam', FOR_KARIM],
  ['Laila Ragab', ALL],
  ['Adel Gamal', ALL],
  ['Rehab Morsy', ALL],
  ['Ehab Zidan', FOR_KARIM],
  ['Mahmoud Shalaby', ALL],
];
const rows: SharedPatient[] = PEOPLE.map(([name, sections], i) => ({ __typename: 'SharedPatient', patientId: `patient-${i + 1}`, displayName: name, sections, expiresAt: null }));

function show(list = rows) {
  return render(
    <MemoryRouter>
      <main>
        <SharedPatientsList
          headingId="shared-heading"
          heading="Shared with you"
          rows={list}
          loading={false}
          recordPath={(id) => `/doctor/patients/${id}`}
          openLabelOf={(name) => `Open record of ${name}`}
          nameHidden="Name not shared with you"
          emptyMessage="No patients share their record with you yet."
          noMatchHint="Check the spelling, or find them by National ID above."
        />
      </main>
    </MemoryRouter>,
  );
}

const names = () => screen.getAllByRole('link', { name: /^Open record of / }).map((l) => l.getAttribute('aria-label')!.replace('Open record of ', ''));

describe('SharedPatientsList', () => {
  it('counts everyone, lists them by name 20 at a time, and says "Whole record" rather than all eight parts', async () => {
    const { container } = show();
    expect(screen.getByRole('heading', { name: /^Shared with you\s*:\s*23$/ })).toBeInTheDocument();
    expect(names()).toHaveLength(PAGE_SIZE);
    expect(names().slice(0, 3)).toEqual(['Adel Gamal', 'Amr Morsy', 'Aya Abdelrahman']);

    const adel = screen.getByRole('link', { name: 'Open record of Adel Gamal' }).closest('tr')!;
    expect(within(adel).getByText('Whole record')).toBeInTheDocument();
    const amr = screen.getByRole('link', { name: 'Open record of Amr Morsy' }).closest('tr')!;
    expect(amr.textContent).toContain('Personal details, Diagnoses, Prescriptions, Allergies, and Long-term conditions');
    expect(screen.getByRole('link', { name: 'Open record of Adel Gamal' })).toHaveAttribute('href', '/doctor/patients/patient-20');

    expect(screen.getByRole('status')).toHaveTextContent('Showing 20 of 23');
    fireEvent.click(screen.getByRole('button', { name: 'Show 3 more' }));
    expect(names()).toHaveLength(23);
    expect(screen.queryByRole('button', { name: /^Show \d+ more$/ })).not.toBeInTheDocument();

    expect((await axe.run(container)).violations).toEqual([]);
  });

  it('filters by any part of the name, and points somewhere useful when no one matches', () => {
    show();
    const filter = screen.getByRole('searchbox', { name: 'Find by name' });
    fireEvent.change(filter, { target: { value: 'abdel' } });
    expect(names()).toEqual(['Aya Abdelrahman', 'Yehia Abdelrahman']);
    expect(screen.getByRole('status')).toHaveTextContent('Showing 2 of 2');

    fireEvent.change(filter, { target: { value: 'Sara' } });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('No one called “Sara” shares their record. Check the spelling, or find them by National ID above.');
  });

  it('keeps short lists plain: no filter, no paging', () => {
    show(rows.slice(0, 3));
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(names()).toHaveLength(3);
  });
});
