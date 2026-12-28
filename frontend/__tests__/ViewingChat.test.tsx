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

  it('hides phone on disconnect, resyncs on reconnect after revocation, preserves mid-GET events, and deduplicates by ID', async () => {
    jest.useFakeTimers();
    const initialMsg = {
      id: 'msg-old',
      viewingRequestId: 'vr-reconnect',
      senderId: 'owner-1',
      senderName: 'Chủ phòng A',
      content: 'Tin nhắn ban đầu',
      createdAt: '2026-12-26T09:00:00Z',
    };
    const missedMsg = {
      id: 'msg-missed',
      viewingRequestId: 'vr-reconnect',
      senderId: 'owner-1',
      senderName: 'Chủ phòng A',
      content: 'Tin nhắn gửi lúc mất mạng',
      createdAt: '2026-12-26T09:05:00Z',
    };
    const liveDuringGetMsg = {
      id: 'msg-live',
      viewingRequestId: 'vr-reconnect',
      senderId: 'owner-1',
      senderName: 'Chủ phòng A',
      content: 'Tin nhắn đến lúc GET đang chạy',
      createdAt: '2026-12-26T09:06:00Z',
    };

    let resolveResync!: (value: ReturnType<typeof response>) => void;
    const pendingResync = new Promise<ReturnType<typeof response>>(resolve => {
      resolveResync = resolve;
    });

    fetchMock
      .mockResolvedValueOnce(
        response({
          viewingRequestId: 'vr-reconnect',
          listingId: 'listing-1',
          listingTitle: 'Studio ban công',
          preferredAt: '2027-01-10T09:00:00Z',
          currentUserId: 'tenant-1',
          owner: false,
          otherPartyName: 'Chủ phòng A',
          ownerPhoneShared: true,
          ownerPhone: '+84987654321',
          messages: [initialMsg],
        }),
      )
      .mockReturnValueOnce(pendingResync);

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ViewingChatScreen
          token="tenant-token"
          viewingRequestId="vr-reconnect"
          onBack={jest.fn()}
          onExpired={jest.fn()}
        />,
      );
    });

    try {
      const ws1 = wsInstances[0];
      await act(() => {
        ws1.onopen?.();
      });
      // Tenant initially sees shared phone and call button
      expect(visibleText(tree)).toContain('+84987654321');
      expect(button(tree, 'Gọi chủ phòng')).toBeDefined();
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Disconnect: phone number and call button must immediately hide
      await act(() => {
        ws1.onclose?.();
      });
      expect(visibleText(tree)).not.toContain('+84987654321');
      expect(button(tree, 'Gọi chủ phòng')).toBeUndefined();
      expect(visibleText(tree)).toContain('Đang đồng bộ');

      // Reconnect triggers a second GET /chat; phone stays hidden while GET is pending
      await act(() => {
        jest.advanceTimersByTime(3000);
      });
      expect(wsInstances).toHaveLength(2);
      const ws2 = wsInstances[1];
      await act(() => {
        ws2.onopen?.();
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock).toHaveBeenLastCalledWith(
        expect.stringMatching(/\/api\/v1\/viewing-requests\/vr-reconnect\/chat$/),
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: 'Bearer tenant-token' }),
        }),
      );
      expect(visibleText(tree)).not.toContain('+84987654321');
      expect(button(tree, 'Gọi chủ phòng')).toBeUndefined();

      // Events arrive over ws2 WHILE the resync GET is still in flight (including a duplicate of missedMsg)
      await act(() => {
        ws2.onmessage?.({
          data: JSON.stringify({
            type: 'MESSAGE',
            viewingRequestId: 'vr-reconnect',
            message: missedMsg,
          }),
        });
        ws2.onmessage?.({
          data: JSON.stringify({
            type: 'MESSAGE',
            viewingRequestId: 'vr-reconnect',
            message: liveDuringGetMsg,
          }),
        });
      });

      // Resync GET resolves: owner revoked sharing while disconnected + sent missedMsg
      await act(async () => {
        resolveResync(
          response({
            viewingRequestId: 'vr-reconnect',
            listingId: 'listing-1',
            listingTitle: 'Studio ban công',
            preferredAt: '2027-01-10T09:00:00Z',
            currentUserId: 'tenant-1',
            owner: false,
            otherPartyName: 'Chủ phòng A',
            ownerPhoneShared: false,
            ownerPhone: null,
            messages: [initialMsg, missedMsg],
          }),
        );
        await pendingResync;
      });

      // Stale phone stays hidden; missed & in-flight messages are present and deduped
      expect(visibleText(tree)).not.toContain('+84987654321');
      expect(button(tree, 'Gọi chủ phòng')).toBeUndefined();
      expect(visibleText(tree)).toContain('Chủ phòng chưa chia sẻ số điện thoại.');
      expect(visibleText(tree)).toContain('Trực tiếp (WebSocket)');

      const renderedTexts = tree.root
        .findAllByType(Text)
        .map(node => String(node.props.children));
      expect(renderedTexts.filter(t => t === initialMsg.content)).toHaveLength(1);
      expect(renderedTexts.filter(t => t === missedMsg.content)).toHaveLength(1);
      expect(
        renderedTexts.filter(t => t === liveDuringGetMsg.content),
      ).toHaveLength(1);
    } finally {
      await act(() => tree.unmount());
      jest.useRealTimers();
    }
  });

  it('reveals contact info again only after reconnect GET finishes and preserves mid-GET CONTACT_SHARING events', async () => {
    jest.useFakeTimers();
    let resolveResync!: (value: ReturnType<typeof response>) => void;
    const pendingResync = new Promise<ReturnType<typeof response>>(resolve => {
      resolveResync = resolve;
    });

    fetchMock
      .mockResolvedValueOnce(
        response({
          viewingRequestId: 'vr-reshare',
          listingId: 'listing-1',
          listingTitle: 'Studio ban công',
          preferredAt: '2027-01-10T09:00:00Z',
          currentUserId: 'tenant-1',
          owner: false,
          otherPartyName: 'Chủ phòng A',
          ownerPhoneShared: true,
          ownerPhone: '+84911112222',
          messages: [],
        }),
      )
      .mockReturnValueOnce(pendingResync);

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ViewingChatScreen
          token="tenant-token"
          viewingRequestId="vr-reshare"
          onBack={jest.fn()}
          onExpired={jest.fn()}
        />,
      );
    });

    try {
      await act(() => {
        wsInstances[0].onopen?.();
      });
      expect(visibleText(tree)).toContain('+84911112222');

      // Disconnect hides phone
      await act(() => {
        wsInstances[0].onclose?.();
      });
      expect(visibleText(tree)).not.toContain('+84911112222');
      expect(button(tree, 'Gọi chủ phòng')).toBeUndefined();

      // Reconnect starts GET; a CONTACT_SHARING event revoking sharing arrives mid-GET
      await act(() => {
        jest.advanceTimersByTime(3000);
      });
      await act(() => {
        wsInstances[1].onopen?.();
      });
      await act(() => {
        wsInstances[1].onmessage?.({
          data: JSON.stringify({
            type: 'CONTACT_SHARING',
            viewingRequestId: 'vr-reshare',
            ownerPhoneShared: false,
            ownerPhone: null,
          }),
        });
      });

      // Even if the GET snapshot was captured right before revocation (still true),
      // the buffered CONTACT_SHARING=false event wins after GET resolves!
      await act(async () => {
        resolveResync(
          response({
            viewingRequestId: 'vr-reshare',
            listingId: 'listing-1',
            listingTitle: 'Studio ban công',
            preferredAt: '2027-01-10T09:00:00Z',
            currentUserId: 'tenant-1',
            owner: false,
            otherPartyName: 'Chủ phòng A',
            ownerPhoneShared: true,
            ownerPhone: '+84911112222',
            messages: [],
          }),
        );
        await pendingResync;
      });

      expect(visibleText(tree)).not.toContain('+84911112222');
      expect(button(tree, 'Gọi chủ phòng')).toBeUndefined();
      expect(visibleText(tree)).toContain('Chủ phòng chưa chia sẻ số điện thoại.');
    } finally {
      await act(() => tree.unmount());
      jest.useRealTimers();
    }
  });
});
