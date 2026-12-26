import React from 'react';
import { Linking, Switch, Text, TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import ViewingChatScreen from '../src/listings/ViewingChatScreen';

const fetchMock = jest.fn();
const originalFetch = globalThis.fetch;
const originalWebSocket = globalThis.WebSocket;

type MockWsInstance = {
  url: string;
  onopen: (() => void) | null;
  onmessage: ((event: { data: string }) => void) | null;
  onerror: (() => void) | null;
  onclose: (() => void) | null;
  close: jest.Mock;
};

const wsInstances: MockWsInstance[] = [];

class MockWebSocket {
  url: string;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  close = jest.fn();

  constructor(url: string) {
    this.url = url;
    wsInstances.push(this);
  }
}

function response(data: unknown, message = '', status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => ({ message, data }),
  };
}

function visibleText(tree: ReactTestRenderer.ReactTestRenderer) {
  return tree.root.findAllByType(Text).map(node => String(node.props.children)).join(' ');
}

function button(tree: ReactTestRenderer.ReactTestRenderer, label: string) {
  return tree.root.findAll(
    node =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === 'function',
  )[0];
}

describe('Card 14 & 18: ViewingChatScreen (WebSocket + Phone Sharing)', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    wsInstances.length = 0;
    globalThis.fetch = fetchMock;
    (globalThis as unknown as { WebSocket: unknown }).WebSocket = MockWebSocket;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    globalThis.WebSocket = originalWebSocket;
  });

  it('connects WebSocket, receives real-time messages and phone-sharing updates, and calls owner phone', async () => {
    const openUrlSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    fetchMock
      .mockResolvedValueOnce(
        response({
          viewingRequestId: 'vr-1',
          listingId: 'listing-1',
          listingTitle: 'Studio ban công',
          preferredAt: '2027-01-10T09:00:00Z',
          currentUserId: 'tenant-1',
          owner: false,
          otherPartyName: 'Chủ phòng A',
          ownerPhoneShared: false,
          ownerPhone: null,
          messages: [],
        }),
      )
      .mockResolvedValueOnce(
        response(
          {
            id: 'msg-1',
            viewingRequestId: 'vr-1',
            senderId: 'tenant-1',
            senderName: 'Người thuê B',
            content: 'Em chào anh ạ!',
            createdAt: '2026-12-25T10:00:00Z',
          },
          '',
          201,
        ),
      );

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ViewingChatScreen
          token="tenant-token"
          viewingRequestId="vr-1"
          onBack={jest.fn()}
          onExpired={jest.fn()}
        />,
      );
    });

    try {
      const ws = wsInstances[wsInstances.length - 1];
      expect(ws?.url).toContain('/ws/viewing-chat/vr-1?token=tenant-token');
      expect(visibleText(tree)).toContain('Chủ phòng chưa chia sẻ số điện thoại.');

      await act(() => {
        ws?.onopen?.();
      });
      expect(visibleText(tree)).toContain('Trực tiếp (WebSocket)');

      // Tenant sends a message
      await act(() => {
        tree.root.findByType(TextInput).props.onChangeText('Em chào anh ạ!');
      });
      await act(async () => button(tree, 'Gửi tin nhắn')!.props.onPress());
      expect(visibleText(tree)).toContain('Em chào anh ạ!');

      // Owner replies in real time via WebSocket
      await act(() => {
        ws?.onmessage?.({
          data: JSON.stringify({
            type: 'MESSAGE',
            viewingRequestId: 'vr-1',
            message: {
              id: 'msg-2',
              viewingRequestId: 'vr-1',
              senderId: 'owner-1',
              senderName: 'Chủ phòng A',
              content: 'Chào em, 9h mai qua xem nhé.',
              createdAt: '2026-12-25T10:01:00Z',
            },
          }),
        });
      });
      expect(visibleText(tree)).toContain('Chào em, 9h mai qua xem nhé.');

      // Owner enables phone sharing in real time via WebSocket
      await act(() => {
        ws?.onmessage?.({
          data: JSON.stringify({
            type: 'CONTACT_SHARING',
            viewingRequestId: 'vr-1',
            ownerPhoneShared: true,
            ownerPhone: '+84987654321',
          }),
        });
      });
      expect(visibleText(tree)).toContain('+84987654321');
      await act(() => button(tree, 'Gọi chủ phòng')!.props.onPress());
      expect(openUrlSpy).toHaveBeenCalledWith('tel:+84987654321');
    } finally {
      await act(() => tree.unmount());
      expect(wsInstances[wsInstances.length - 1]?.close).toHaveBeenCalledTimes(1);
      openUrlSpy.mockRestore();
    }
  });

  it('allows owner to toggle phone sharing switch', async () => {
    fetchMock
      .mockResolvedValueOnce(
        response({
          viewingRequestId: 'vr-2',
          listingId: 'listing-2',
          listingTitle: 'Phòng trung tâm',
          preferredAt: '2027-01-10T09:00:00Z',
          currentUserId: 'owner-1',
          owner: true,
          otherPartyName: 'Người thuê B',
          ownerPhoneShared: false,
          ownerPhone: null,
          messages: [],
        }),
      )
      .mockResolvedValueOnce(
        response({
          viewingRequestId: 'vr-2',
          listingId: 'listing-2',
          listingTitle: 'Phòng trung tâm',
          preferredAt: '2027-01-10T09:00:00Z',
          currentUserId: 'owner-1',
          owner: true,
          otherPartyName: 'Người thuê B',
          ownerPhoneShared: true,
          ownerPhone: '+84912345678',
          messages: [],
        }),
      );

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ViewingChatScreen
          token="owner-token"
          viewingRequestId="vr-2"
          onBack={jest.fn()}
          onExpired={jest.fn()}
        />,
      );
    });

    try {
      await act(async () => {
        tree.root.findByType(Switch).props.onValueChange(true);
      });
      expect(fetchMock).toHaveBeenLastCalledWith(
        expect.stringMatching(/\/api\/v1\/viewing-requests\/vr-2\/contact-sharing$/),
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ shared: true }),
        }),
      );
      expect(visibleText(tree)).toContain('Đang chia sẻ: +84912345678');
    } finally {
      await act(() => tree.unmount());
    }
  });
});
