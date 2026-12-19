import { ApolloClient, ApolloLink, InMemoryCache } from '@apollo/client';
import { Observable } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';
import { graphql } from '../gql';
import { getSession, getSignOutReason, startSession } from '../auth/session';
import { authPayload, mockAuthFetch, resetSession, unauthenticated } from '../test/auth';
import { authLink } from './apollo';

const MeQuery = graphql(`
  query LinkTestMe {
    me {
      id
    }
  }
`);

/** A client whose "server" answers from a list, recording the Authorization header it got. */
function clientAnswering(...responses: unknown[]) {
  const seen: (string | undefined)[] = [];
  const server = new ApolloLink((operation) => {
    seen.push((operation.getContext().headers as Record<string, string> | undefined)?.authorization);
    return new Observable((observer) => {
      observer.next(responses.shift() as ApolloLink.Result);
      observer.complete();
    });
  });
  const client = new ApolloClient({ link: ApolloLink.from([authLink, server]), cache: new InMemoryCache() });
  return { client, seen };
}

const me = { data: { me: { __typename: 'User', id: 'user-patient' } } };

afterEach(resetSession);

describe('authLink', () => {
  it('sends the access token', async () => {
    startSession(authPayload('patient', 'abc'));
    const { client, seen } = clientAnswering(me);
    await client.query({ query: MeQuery });
    expect(seen).toEqual(['Bearer abc']);
  });

  it('refreshes a stale token and retries once', async () => {
    startSession(authPayload('patient', 'old'));
    mockAuthFetch(() => ({ data: { refreshSession: authPayload('patient', 'new') } }));
    const { client, seen } = clientAnswering(unauthenticated('TOKEN_EXPIRED'), me);
    const { data } = await client.query({ query: MeQuery });
    expect(data?.me?.id).toBe('user-patient');
    expect(seen).toEqual(['Bearer old', 'Bearer new']);
  });

  it('refreshes before sending when the token is about to expire', async () => {
    startSession(authPayload('patient', 'expiring', 10_000));
    const calls = mockAuthFetch(() => ({ data: { refreshSession: authPayload('patient', 'new') } }));
    const { client, seen } = clientAnswering(me);
    await client.query({ query: MeQuery });
    expect(calls.map((c) => c.operationName)).toEqual(['RefreshSession']);
    expect(seen).toEqual(['Bearer new']);
  });

  it('signs out when the server ended the session for good', async () => {
    startSession(authPayload());
    const { client } = clientAnswering(unauthenticated('SESSION_IDLE_TIMEOUT'));
    await expect(client.query({ query: MeQuery })).rejects.toThrow();
    expect(getSession()).toBeNull();
    expect(getSignOutReason()).toBe('idle');
  });
});
