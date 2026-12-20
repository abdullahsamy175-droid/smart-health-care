import { graphql } from '../gql';

export const AppointmentFields = graphql(`
  fragment AppointmentFields on Appointment {
    id
    status
    start
    end
    requestedStart
    reason
    responseNote
    cancelledByPatient
    patientId
    patientName
    patientAge
    doctorId
    doctorName
    doctorSpecialty
    hospitalId
    hospitalName
    createdAt
  }
`);

export const MyAppointmentsQuery = graphql(`
  query MyAppointments {
    myAppointments {
      ...AppointmentFields
    }
  }
`);

export const RequestAppointmentMutation = graphql(`
  mutation RequestAppointment($input: RequestAppointmentInput!) {
    requestAppointment(input: $input) {
      ...AppointmentFields
    }
  }
`);

export const CancelMyAppointmentMutation = graphql(`
  mutation CancelMyAppointment($id: ID!) {
    cancelMyAppointment(id: $id) {
      ...AppointmentFields
    }
  }
`);

export const ClinicAppointmentsQuery = graphql(`
  query ClinicAppointments($past: Boolean!) {
    clinicAppointments(past: $past) {
      ...AppointmentFields
    }
  }
`);

export const ConfirmAppointmentMutation = graphql(`
  mutation ConfirmAppointment($id: ID!, $input: ConfirmAppointmentInput) {
    confirmAppointment(id: $id, input: $input) {
      ...AppointmentFields
    }
  }
`);

export const DeclineAppointmentMutation = graphql(`
  mutation DeclineAppointment($id: ID!, $note: String!) {
    declineAppointment(id: $id, note: $note) {
      ...AppointmentFields
    }
  }
`);

export const RecordAppointmentOutcomeMutation = graphql(`
  mutation RecordAppointmentOutcome($id: ID!, $outcome: AppointmentOutcome!) {
    recordAppointmentOutcome(id: $id, outcome: $outcome) {
      ...AppointmentFields
    }
  }
`);
