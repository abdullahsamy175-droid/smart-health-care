import { recordAudit, verifyAuditChain } from '../../services/audit/index.js';
import { type GraphQLContext, requireRole } from '../context.js';

export const auditTypeDefs = /* GraphQL */ `
  type AuditChainProblem {
    "HASH_MISMATCH (entry edited), BROKEN_LINK (entry deleted, inserted or re-hashed) or HEAD_MISMATCH (entries cut off at the end)"
    kind: String!
    auditId: ID
    detail: String!
  }

  type AuditChainReport {
    valid: Boolean!
    checkedRows: Int!
    lastId: ID
    problem: AuditChainProblem
    verifiedAt: String!
  }

  extend type Query {
    "Re-computes every hash in the audit log and checks the chain. Admins only."
    verifyAuditChain: AuditChainReport!
  }
`;

export const auditResolvers = {
  Query: {
    verifyAuditChain: async (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const auth = requireRole(ctx, 'audit:read');
      const report = await verifyAuditChain();
      await recordAudit(ctx.db, {
        action: 'read',
        entityType: 'audit_chain',
        actorUserId: auth.userId,
        actorRole: auth.role,
        ...ctx.meta,
        details: { valid: report.valid, checkedRows: report.checkedRows, problem: report.problem?.kind ?? null },
      });
      return {
        ...report,
        lastId: report.lastId === null ? null : String(report.lastId),
        verifiedAt: report.verifiedAt.toISOString(),
        problem: report.problem && {
          ...report.problem,
          auditId: report.problem.auditId === null ? null : String(report.problem.auditId),
        },
      };
    },
  },
};
