import { adminResolvers, adminTypeDefs } from './modules/admin.js';
import { appointmentsResolvers, appointmentsTypeDefs } from './modules/appointments.js';
import { auditResolvers, auditTypeDefs } from './modules/audit.js';
import { authResolvers, authTypeDefs } from './modules/auth.js';
import { clinicalResolvers, clinicalTypeDefs } from './modules/clinical.js';
import { consentsResolvers, consentsTypeDefs } from './modules/consents.js';
import { directoryResolvers, directoryTypeDefs } from './modules/directory.js';
import { emergencyCardResolvers, emergencyCardTypeDefs } from './modules/emergencyCard.js';
import { healthResolvers, healthTypeDefs } from './modules/health.js';
import { prescriptionsResolvers, prescriptionsTypeDefs } from './modules/prescriptions.js';
import { recordsResolvers, recordsTypeDefs } from './modules/records.js';
import { remindersResolvers, remindersTypeDefs } from './modules/reminders.js';
import { scalarResolvers, scalarTypeDefs } from './scalars.js';

// Each module contributes its own typeDefs and resolvers.
export const typeDefs = [scalarTypeDefs, healthTypeDefs, authTypeDefs, auditTypeDefs, directoryTypeDefs, adminTypeDefs, recordsTypeDefs, consentsTypeDefs, clinicalTypeDefs, prescriptionsTypeDefs, emergencyCardTypeDefs, appointmentsTypeDefs, remindersTypeDefs];
export const resolvers = [scalarResolvers, healthResolvers, authResolvers, auditResolvers, directoryResolvers, adminResolvers, recordsResolvers, consentsResolvers, clinicalResolvers, prescriptionsResolvers, emergencyCardResolvers, appointmentsResolvers, remindersResolvers];
