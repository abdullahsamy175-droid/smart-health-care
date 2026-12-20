import { graphql } from '../gql';

export const ReminderFields = graphql(`
  fragment ReminderFields on MedicineReminder {
    id
    prescriptionItemId
    prescriptionId
    medicine
    strength
    dosage
    frequency
    times
    timeZone
    startsOn
    endsOn
  }
`);

export const MyRemindersQuery = graphql(`
  query MyReminders {
    myReminders {
      ...ReminderFields
    }
  }
`);

export const SetReminderMutation = graphql(`
  mutation SetReminder($input: SetReminderInput!) {
    setReminder(input: $input) {
      ...ReminderFields
    }
  }
`);

export const StopReminderMutation = graphql(`
  mutation StopReminder($id: ID!) {
    stopReminder(id: $id)
  }
`);

/** Times to start from, read from how often the doctor said to take it. The patient can change them. */
export function suggestTimes(frequency: string): string[] {
  const f = frequency.toLowerCase();
  const every = /every\s+(\d+)\s*h/.exec(f);
  if (every) {
    const hours = Number(every[1]);
    if (hours >= 24) return ['08:00'];
    if (hours >= 12) return ['08:00', '20:00'];
    if (hours >= 8) return ['06:00', '14:00', '22:00'];
    if (hours >= 6) return ['06:00', '12:00', '18:00', '23:00'];
    return ['08:00'];
  }
  if (/four times|4 times|\bqid\b/.test(f)) return ['08:00', '12:00', '16:00', '20:00'];
  if (/three times|3 times|\btid\b/.test(f)) return ['08:00', '14:00', '20:00'];
  if (/twice|two times|2 times|\bbid\b/.test(f)) return ['08:00', '20:00'];
  if (/night|bedtime/.test(f)) return ['22:00'];
  return ['08:00'];
}

/** Where the patient is, for "08:00" to mean their 08:00. */
export const localTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Cairo';
