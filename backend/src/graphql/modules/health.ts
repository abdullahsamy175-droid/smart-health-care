import { pingDatabase } from '../../db/client.js';
import type { GraphQLContext } from '../context.js';

export const healthTypeDefs = /* GraphQL */ `
  enum DatabaseStatus {
    connected
    disconnected
  }

  type Health {
    "ok when the API and database are both up, degraded otherwise"
    status: String!
    database: DatabaseStatus!
    uptimeSeconds: Int!
    timestamp: String!
  }

  type Query {
    "Liveness check. Public: exposes no patient data."
    health: Health!
  }
`;

export const healthResolvers = {
  Query: {
    health: async (_parent: unknown, _args: unknown, _ctx: GraphQLContext) => {
      const dbUp = await pingDatabase();
      return {
        status: dbUp ? 'ok' : 'degraded',
        database: dbUp ? 'connected' : 'disconnected',
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      };
    },
  },
};
