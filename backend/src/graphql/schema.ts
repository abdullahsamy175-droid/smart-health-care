import { healthResolvers, healthTypeDefs } from './modules/health.js';

// Each module contributes its own typeDefs and resolvers.
// Step 2.7 adds: auth, patients, records, diagnoses, prescriptions, labs, consents, appointments...
export const typeDefs = [healthTypeDefs];
export const resolvers = [healthResolvers];
