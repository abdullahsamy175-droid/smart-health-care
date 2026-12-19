import { graphql } from '../gql';

export const AuthPayloadFields = graphql(`
  fragment AuthPayloadFields on AuthPayload {
    accessToken
    accessTokenExpiresAt
    user {
      id
      email
      fullName
      role
      permissions
    }
  }
`);

export const LoginMutation = graphql(`
  mutation Login($email: String!, $password: String!) {
    login(email: $email, password: $password) {
      ...AuthPayloadFields
    }
  }
`);

export const RefreshSessionMutation = graphql(`
  mutation RefreshSession {
    refreshSession {
      ...AuthPayloadFields
    }
  }
`);

export const LogoutMutation = graphql(`
  mutation Logout {
    logout
  }
`);

export const RegisterPatientMutation = graphql(`
  mutation RegisterPatient($input: RegisterPatientInput!) {
    registerPatient(input: $input) {
      userId
      status
      message
    }
  }
`);

export const VerifyEmailMutation = graphql(`
  mutation VerifyEmail($email: String!, $code: String!) {
    verifyEmail(email: $email, code: $code) {
      ...AuthPayloadFields
    }
  }
`);

export const ResendCodeMutation = graphql(`
  mutation ResendVerificationCode($email: String!) {
    resendVerificationCode(email: $email)
  }
`);

export const ActivateAccountMutation = graphql(`
  mutation ActivateAccount($email: String!, $code: String!, $password: String!) {
    activateAccount(email: $email, code: $code, password: $password) {
      ...AuthPayloadFields
    }
  }
`);
