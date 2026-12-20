import { graphql } from '../gql';

export const MyNotificationsQuery = graphql(`
  query MyNotifications {
    myNotifications(paging: { limit: 100 }) {
      id
      type
      title
      body
      data
      readAt
      createdAt
    }
  }
`);

/** Only what the bell needs: how many are unread (the list is capped at 100, plenty for a badge). */
export const UnreadNotificationsQuery = graphql(`
  query UnreadNotifications {
    myNotifications(unreadOnly: true, paging: { limit: 100 }) {
      id
    }
  }
`);

export const MarkNotificationsReadMutation = graphql(`
  mutation MarkNotificationsRead($ids: [ID!]!) {
    markNotificationsRead(ids: $ids)
  }
`);
