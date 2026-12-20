import http from 'node:http';
import { ApolloServer } from '@apollo/server';
import { ApolloServerPluginDrainHttpServer } from '@apollo/server/plugin/drainHttpServer';
import { expressMiddleware } from '@as-integrations/express5';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env, isProduction } from './config/env.js';
import { buildContext, type GraphQLContext } from './graphql/context.js';
import { filesRouter } from './http/files.js';
import { depthLimitRule, GRAPHQL_LIMITS, rootFieldLimitRule } from './graphql/limits.js';
import { resolvers, typeDefs } from './graphql/schema.js';
import { maskInternalError } from './graphql/errors.js';

export async function createApp() {
  const app = express();
  const httpServer = http.createServer(app);

  const apollo = new ApolloServer<GraphQLContext>({
    typeDefs,
    resolvers,
    introspection: !isProduction,
    // Size, depth and breadth limits (Phase 6.2). Batched requests stay off (Apollo's default),
    // and Apollo's CSRF prevention stays on (also its default).
    parseOptions: { maxLexicalTokens: GRAPHQL_LIMITS.maxTokens },
    validationRules: [depthLimitRule, rootFieldLimitRule],
    allowBatchedHttpRequests: false,
    csrfPrevention: true,
    plugins: [ApolloServerPluginDrainHttpServer({ httpServer })],
    formatError: (formatted, error) => maskInternalError(formatted, error, isProduction),
  });
  await apollo.start();

  app.disable('x-powered-by');
  // Behind a load balancer, take the client's address from X-Forwarded-For (rate limits, audit).
  app.set('trust proxy', env.TRUST_PROXY);
  // The Apollo Sandbox page loads scripts from Apollo's CDN, so the strict CSP is production-only.
  app.use(helmet({ contentSecurityPolicy: isProduction ? undefined : false, crossOriginEmbedderPolicy: false }));

  app.use(
    '/graphql',
    cors<cors.CorsRequest>({ origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()), credentials: true }),
    express.json({ limit: '1mb' }),
    expressMiddleware(apollo, { context: buildContext }),
  );

  app.use(
    '/api/files',
    cors<cors.CorsRequest>({
      origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()),
      credentials: true,
      exposedHeaders: ['Content-Disposition'],
    }),
    filesRouter(),
  );

  return { app, httpServer, apollo };
}
