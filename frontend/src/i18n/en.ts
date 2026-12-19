/** English strings. Every visible string goes through t(); Arabic (ar.ts) mirrors these keys. */
export const en = {
  app: {
    name: 'Smart HealthCare',
    tagline: 'One medical record, shared only with the people you choose.',
  },
  status: {
    checking: 'Checking the connection to the server…',
    connected: 'Server connected. Database: {{database}}.',
    unreachable: 'Can’t reach the server. Make sure the backend is running.',
  },
  notFound: {
    title: 'Page not found',
    back: 'Go to the home page',
  },
} as const;

/** Same shape as English, with string values (other languages fill these in). */
type Strings<T> = { [K in keyof T]: T[K] extends string ? string : Strings<T[K]> };
export type Resources = Strings<typeof en>;
