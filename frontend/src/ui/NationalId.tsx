import { useTranslation } from 'react-i18next';
import { cx } from './cx';

/*
 * The signature of the design: the 14-digit Egyptian National ID set as its labelled parts,
 * like the printed line on the card.
 * Digits: century (1) · birth date YYMMDD (6) · governorate (2) · serial (3) · sex (1, odd = male) · check (1).
 *
 * Rule: a part is explained only from digits the viewer can see. The API sends staff the last
 * four digits, so for them only the sex digit is explained; hidden digits are never rebuilt from
 * other details (such as the date of birth), because that would undo the masking.
 */
export interface NationalIdProps {
  /** 14 digits, or the API's masked form ("**********3456"). */
  value: string;
  size?: 'md' | 'sm';
  className?: string;
}

const SEGMENTS = [
  { key: 'century', from: 0, to: 1 },
  { key: 'birthDate', from: 1, to: 7 },
  { key: 'governorate', from: 7, to: 9 },
  { key: 'serial', from: 9, to: 12 },
  { key: 'sex', from: 12, to: 13 },
  { key: 'check', from: 13, to: 14 },
] as const;

const CENTURY: Record<string, number> = { '2': 1900, '3': 2000 };

export function NationalId({ value, size = 'md', className }: NationalIdProps) {
  const { t, i18n } = useTranslation();
  const digits = value.replace(/[\s-]/g, '').padStart(14, '*').slice(-14);
  const masked = digits.includes('*');
  const known = (from: number, to: number) => !digits.slice(from, to).includes('*');

  const century = known(0, 1) ? CENTURY[digits[0]!] : undefined;
  const dob = century && known(1, 7) ? decodeBirth(century, digits) : undefined;
  const govCode = known(7, 9) ? digits.slice(7, 9) : undefined;
  const sex = known(12, 13) ? (Number(digits[12]) % 2 ? 'male' : 'female') : undefined;

  const meaning: Record<(typeof SEGMENTS)[number]['key'], string | undefined> = {
    century: century ? t('nid.centuryValue', { century }) : undefined,
    birthDate: dob ? new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(dob) : undefined,
    governorate: govCode ? t(`governorates.${govCode}` as 'governorates.01', { defaultValue: govCode }) : undefined,
    serial: undefined,
    sex: sex ? t(`sex.${sex}`) : undefined,
    check: undefined,
  };

  const summary = masked ? t('nid.maskedSummary', { last4: digits.slice(-4) }) : t('nid.fullSummary', { digits: digits.split('').join(' ') });

  return (
    <div className={cx('tabular', className)}>
      <span className="sr-only">{summary}</span>
      {/* Digits always read left to right, also in Arabic. */}
      <div dir="ltr" aria-hidden className="flex flex-wrap items-start gap-y-3 rtl:justify-end">
        {SEGMENTS.map((seg) => (
          <div key={seg.key} className="flex flex-col items-start border-s border-id-200 px-2.5 first:border-s-0 first:ps-0 last:pe-0">
            <span className={cx('flex font-semibold leading-none text-ink', size === 'md' ? 'text-xl sm:text-2xl' : 'text-base')}>
              {digits
                .slice(seg.from, seg.to)
                .split('')
                .map((d, i) => (
                  <span key={i} className="inline-flex h-[1em] w-[0.64em] items-center justify-center">
                    {d === '*' ? <span className="h-[0.14em] w-[0.42em] rounded-full bg-ink-faint/40" /> : d}
                  </span>
                ))}
            </span>
            <span className="mt-2 text-[0.75rem] leading-4 text-ink-muted">{t(`nid.${seg.key}`)}</span>
            {meaning[seg.key] && <span className="text-[0.8125rem] font-medium leading-4 text-ink">{meaning[seg.key]}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

function decodeBirth(century: number, digits: string): Date | undefined {
  const y = century + Number(digits.slice(1, 3));
  const m = Number(digits.slice(3, 5));
  const day = Number(digits.slice(5, 7));
  const d = new Date(Date.UTC(y, m - 1, day));
  return d.getUTCMonth() === m - 1 && d.getUTCDate() === day ? d : undefined;
}
