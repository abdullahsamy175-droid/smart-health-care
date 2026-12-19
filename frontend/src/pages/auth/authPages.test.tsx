import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import axe from 'axe-core';
import { GraphQLError } from 'graphql';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { LoginMutation, RegisterPatientMutation } from '../../auth/documents';
import { endSession, getSession } from '../../auth/session';
import { authPayload, resetSession } from '../../test/auth';
import { ActivatePage } from './ActivatePage';
import { RegisterPage } from './RegisterPage';
import { SignInPage } from './SignInPage';
import { VerifyEmailPage } from './VerifyEmailPage';

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname}</p>;
}

function renderAt(path: string, mocks: MockLink.MockedResponse[] = []) {
  render(
    <MockedProvider mocks={mocks}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/sign-in" element={<SignInPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/activate" element={<ActivatePage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </MockedProvider>,
  );
}

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(resetSession);

describe('SignInPage', () => {
  const login = (result: MockLink.MockedResponse['result']): MockLink.MockedResponse => ({
    request: { query: LoginMutation, variables: { email: 'sara.ali@demo.test', password: 'Demo-Health-2026' } },
    result,
  });
  const fill = () => {
    type('Email address', ' sara.ali@demo.test ');
    type('Password', 'Demo-Health-2026');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  };

  it('asks for what is missing before sending anything', () => {
    renderAt('/sign-in');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter your email address.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email address')).toHaveFocus();
  });

  it('starts the session on success', async () => {
    renderAt('/sign-in', [login({ data: { login: authPayload('patient') } })]);
    fill();
    await waitFor(() => expect(getSession()?.user.email).toBe('sara.ali@demo.test'));
  });

  it('shows the server’s message and clears the password when it is wrong', async () => {
    renderAt('/sign-in', [login({ errors: [new GraphQLError('Incorrect email or password.', { extensions: { code: 'INVALID_CREDENTIALS' } })] })]);
    fill();
    expect(await screen.findByText('Incorrect email or password.')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toHaveValue('');
    expect(screen.getByLabelText('Password')).toHaveFocus();
  });

  it('offers the email code step for an unverified account', async () => {
    renderAt('/sign-in', [login({ errors: [new GraphQLError('Confirm your email first.', { extensions: { code: 'EMAIL_NOT_VERIFIED' } })] })]);
    fill();
    fireEvent.click(await screen.findByRole('button', { name: 'Enter your code' }));
    expect(screen.getByRole('heading', { name: 'Confirm your email' })).toBeInTheDocument();
    expect(screen.getByText('Enter the 6-digit code we sent to sara.ali@demo.test.')).toBeInTheDocument();
  });

  it('explains why the last session ended, once', () => {
    endSession('idle');
    renderAt('/sign-in');
    expect(screen.getByText(/signed out after 30 minutes without activity/)).toBeInTheDocument();
  });
});

describe('RegisterPage', () => {
  const fillValid = () => {
    type('National ID number', '٢٩٠٠٣١٤٠١٩٠١٢٧');
    type('First name', 'Sara');
    type('Last name', 'Ali');
    type('Email address', 'sara.ali@demo.test');
    type('Choose a password', 'Demo-Health-2026');
    fireEvent.click(screen.getByRole('checkbox'));
  };
  const variables = {
    input: { nationalId: '29003140190127', firstName: 'Sara', lastName: 'Ali', email: 'sara.ali@demo.test', password: 'Demo-Health-2026', consentToDataAggregation: true },
  };

  it('decodes the National ID so people can check it', () => {
    renderAt('/register');
    type('National ID number', '29003140190127');
    expect(screen.getByText('Check that this matches your card:')).toBeInTheDocument();
    expect(screen.getByText('Mar 14, 1990')).toBeInTheDocument();
  });

  it('flags every problem and focuses the first', () => {
    renderAt('/register');
    type('National ID number', '2900314');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.getByText('Your National ID number is 14 digits.')).toBeInTheDocument();
    expect(screen.getByText(/agree to linking your records/)).toBeInTheDocument();
    expect(screen.getByLabelText('National ID number')).toHaveFocus();
  });

  it('puts a server error on the field it is about', async () => {
    renderAt('/register', [
      {
        request: { query: RegisterPatientMutation, variables },
        result: { errors: [new GraphQLError('An account already uses this email.', { extensions: { code: 'BAD_USER_INPUT', field: 'email' } })] },
      },
    ]);
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('An account already uses this email.')).toBeInTheDocument();
    expect(screen.getByLabelText(/Email address/)).toHaveFocus();
  });

  it('goes on to the email code', async () => {
    renderAt('/register', [
      {
        request: { query: RegisterPatientMutation, variables },
        result: { data: { registerPatient: { __typename: 'RegistrationResult', userId: 'u1', status: 'pending_verification', message: 'We sent a code.' } } },
      },
    ]);
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('heading', { name: 'Confirm your email' })).toBeInTheDocument();
    expect(screen.getByText('Account created')).toBeInTheDocument();
    // The email is known, so it isn't asked for again.
    expect(screen.queryByLabelText('Email address')).not.toBeInTheDocument();
  });
});

describe('accessibility', () => {
  // Colour contrast is checked against the tokens in ui/contrast.test.ts (jsdom has no layout).
  it.each(['/sign-in', '/register', '/verify-email', '/activate?email=mona.records@demo.test'])('%s has no axe violations, with errors showing', async (path) => {
    renderAt(path);
    fireEvent.click(screen.getByRole('button', { name: /Sign in|Create account|Confirm and sign in|Activate and sign in/ }));
    const result = await axe.run(document.body, { rules: { 'color-contrast': { enabled: false } } });
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  });
});
