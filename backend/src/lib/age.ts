/** Age in whole years on `now` for a calendar date of birth (YYYY-MM-DD), in UTC so it never shifts a day. */
export function ageOn(dob: string, now = new Date()): number {
  const b = new Date(`${dob}T00:00:00Z`);
  let age = now.getUTCFullYear() - b.getUTCFullYear();
  if (now.getUTCMonth() < b.getUTCMonth() || (now.getUTCMonth() === b.getUTCMonth() && now.getUTCDate() < b.getUTCDate())) age--;
  return age;
}
