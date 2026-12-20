import { describe, expect, it } from 'vitest';
import { codeProblem, emailProblem, nationalIdProblem, newPasswordProblem, normalizeDigits, normalizePhone, phoneProblem } from './validation';

describe('normalizeDigits', () => {
  it('turns Arabic-Indic digits into 0-9 and drops spaces and dashes', () => {
    expect(normalizeDigits('٢٩٠٠٣١٤ ٠١-٩٠١٢٧')).toBe('290031401901' + '27');
  });
});

describe('nationalIdProblem', () => {
  const today = new Date('2026-12-19');
  it('accepts a well-formed ID, in either digit set', () => {
    // Sara Ali's synthetic ID from the demo seed.
    expect(nationalIdProblem('29003140190127', today)).toBeUndefined();
    expect(nationalIdProblem('٢٩٠٠٣١٤٠١٩٠١٢٧', today)).toBeUndefined();
  });
  it('explains what is wrong', () => {
    expect(nationalIdProblem('', today)).toBe('nationalIdMissing');
    expect(nationalIdProblem('2900314019012', today)).toBe('nationalIdLength');
    expect(nationalIdProblem('19003140190127', today)).toBe('nationalIdInvalid'); // century 1
    expect(nationalIdProblem('29002300190127', today)).toBe('nationalIdInvalid'); // 30 February
    expect(nationalIdProblem('29003149990127', today)).toBe('nationalIdInvalid'); // governorate 99
    expect(nationalIdProblem('33001010100127', today)).toBe('nationalIdInvalid'); // born in 2030
  });
});

describe('form rules', () => {
  it('checks email, password and code like the server does', () => {
    expect(emailProblem(' sara.ali@demo.test ')).toBeUndefined();
    expect(emailProblem('sara.ali')).toBe('emailInvalid');
    expect(newPasswordProblem('Demo-Health-2026')).toBeUndefined();
    expect(newPasswordProblem('short1')).toBe('passwordShort');
    expect(newPasswordProblem('onlyletters-here')).toBe('passwordMix');
    expect(newPasswordProblem('١٢٣٤٥٦٧٨٩٠ab')).toBeUndefined(); // Arabic digits count as numbers
    expect(newPasswordProblem('é'.repeat(37) + '1')).toBe('passwordLong'); // 75 bytes
    expect(codeProblem('٠٢٧ ٥٢٢')).toBeUndefined();
    expect(codeProblem('12345')).toBe('codeFormat');
  });
});

describe('phone numbers', () => {
  it('accepts the ways people write them, and stores digits only', () => {
    expect(normalizePhone('٠١٠ ١٢٣٤-٥٦٧٨')).toBe('01012345678');
    expect(normalizePhone('+20 (10) 1234 5678')).toBe('+201012345678');
    expect(phoneProblem('')).toBeUndefined();
    expect(phoneProblem('010 1234 5678')).toBeUndefined();
    expect(phoneProblem('12345')).toBe('phoneInvalid');
    expect(phoneProblem('010-call-me')).toBe('phoneInvalid');
  });
});
