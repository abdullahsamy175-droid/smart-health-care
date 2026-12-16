import { authResolvers, authTypeDefs } from './modules/auth.js';
import { healthResolvers, healthTypeDefs } from './modules/health.js';

// Each module contributes its own typeDefs and resolvers.
// Step 2.7 adds: patients, records, diagnoses, prescriptions, labs, consents, appointments...
export const typeDefs = [healthTypeDefs, authTypeDefs];
export const resolvers = [healthResolvers, authResolvers];
