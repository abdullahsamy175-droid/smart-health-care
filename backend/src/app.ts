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
import { resolvers, typeDefs } from './graphql/schema.js';
import { logger } from './lib/logger.js';

export async function createApp() {
  const app = express();
  const httpServer = http.createServer(app);

  const apollo = new ApolloServer<GraphQLContext>({
    typeDefs,
    resolvers,
    introspection: !isProduction,
    plugins: [ApolloServerPluginDrainHttpServer({ httpServer })],
    // Hide stack traces and internal messages from clients in production.
    formatError: (formatted, error) => {
      if (isProduction && formatted.extensions?.code === 'INTERNAL_SERVER_ERROR') {
        logger.error({ err: error }, 'Unhandled GraphQL error');
        return { message: 'Internal server error', extensions: { code: 'INTERNAL_SERVER_ERROR' } };
      }
      return formatted;
    },
  });
  await apollo.start();

  app.disable('x-powered-by');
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
