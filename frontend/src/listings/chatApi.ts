import { request } from '../api/client';
import { API_BASE_URL } from '../config/api';

export type ViewingChatMessage = {
  id: string;
  viewingRequestId: string;
  senderId: string;
  senderName?: string | null;
  content: string;
  createdAt: string;
};

export type ViewingChat = {
  viewingRequestId: string;
  listingId: string;
  listingTitle?: string | null;
  preferredAt: string;
  currentUserId: string;
  owner: boolean;
  otherPartyName?: string | null;
  ownerPhoneShared: boolean;
  ownerPhone?: string | null;
  messages: ViewingChatMessage[];
};

export type ViewingChatWsEvent =
  | {
      type: 'MESSAGE';
      viewingRequestId: string;
      message: ViewingChatMessage;
    }
  | {
      type: 'CONTACT_SHARING';
      viewingRequestId: string;
      ownerPhoneShared: boolean;
      ownerPhone?: string | null;
    };

export const chatApi = {
  get: (token: string, requestId: string) =>
    request<ViewingChat>('/viewing-requests/' + requestId + '/chat', {
      headers: { Authorization: 'Bearer ' + token },
    }),
  sendMessage: (token: string, requestId: string, content: string) =>
    request<ViewingChatMessage>(
      '/viewing-requests/' + requestId + '/messages',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ content }),
      },
    ),
  setContactSharing: (token: string, requestId: string, shared: boolean) =>
    request<ViewingChat>(
      '/viewing-requests/' + requestId + '/contact-sharing',
      {
        method: 'PATCH',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ shared }),
      },
    ),
  wsUrl: (token: string, requestId: string) => {
    const base = (API_BASE_URL || 'http://127.0.0.1:8080').replace(
      /^http/i,
      'ws',
    );
    return (
      base +
      '/ws/viewing-chat/' +
      requestId +
      '?token=' +
      encodeURIComponent(token)
    );
  },
};
