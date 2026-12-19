import { GraphQLError, GraphQLScalarType, Kind } from 'graphql';

/** ISO-8601 timestamps out; ISO strings in. */
const DateTime = new GraphQLScalarType({
  name: 'DateTime',
  serialize: (v) => (v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString()),
  parseValue: (v) => {
    const d = new Date(String(v));
    if (typeof v !== 'string' || Number.isNaN(d.getTime())) throw new GraphQLError('DateTime must be an ISO-8601 string.');
    return v;
  },
  parseLiteral: (ast) => {
    if (ast.kind !== Kind.STRING || Number.isNaN(new Date(ast.value).getTime())) {
      throw new GraphQLError('DateTime must be an ISO-8601 string.');
    }
    return ast.value;
  },
});

/** Arbitrary JSON, output only (audit details, interaction findings). */
const JSONScalar = new GraphQLScalarType({
  name: 'JSON',
  serialize: (v) => v,
  parseValue: () => {
    throw new GraphQLError('JSON is output only.');
  },
});

export const scalarTypeDefs = /* GraphQL */ `
  scalar DateTime
  scalar JSON

  "The parts of a patient's record that access is granted for."
  enum RecordCategory {
    demographics
    encounters
    diagnoses
    prescriptions
    labs
    allergies
    chronic_conditions
    documents
  }

  input Paging {
    "1-200, default 50"
    limit: Int
    offset: Int
  }
`;

export const scalarResolvers = { DateTime, JSON: JSONScalar };
