import { ApolloClient, HttpLink, InMemoryCache } from '@apollo/client';

/**
 * One client for the whole app. /graphql is same-origin (Vite proxies it in development), so the
 * httpOnly refresh cookie travels with requests. Access tokens and refresh are added in Step 3.2.
 */
export function createApolloClient(uri = '/graphql') {
  return new ApolloClient({
    link: new HttpLink({ uri, credentials: 'same-origin' }),
    cache: new InMemoryCache(),
  });
}
