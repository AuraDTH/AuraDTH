import { useEffect, useRef, useState } from 'react';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

interface SignalMessage {
  type: 'welcome' | 'room:peers' | 'peer:joined' | 'peer:left' | 'signal';
  peerId?: string;
  from?: string;
  target?: string;
  peers?: string[];
  count?: number;
  payload?: {
    sdp?: RTCSessionDescriptionInit;
    candidate?: RTCIceCandidateInit;
  };
}

/**
 * Joins a WebRTC peer room keyed by the canonical channel URL (e.g. "/india/odia/kalinga-tv")
 * via our Express WebSocket signaling endpoint (/ws/signal).
 * Establishes RTCPeerConnection + RTCDataChannel mesh links between viewers of the same channel
 * and tracks the live viewer count.
 */
export function useWebRtcViewers(roomKey: string | null): {
  viewerCount: number;
  webrtcPeers: number;
} {
  const [serverCount, setServerCount] = useState(1);
  const [webrtcPeers, setWebrtcPeers] = useState(0);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const dataChannelsRef = useRef<Map<string, RTCDataChannel>>(new Map());

  useEffect(() => {
    if (!roomKey) {
      setServerCount(1);
      setWebrtcPeers(0);
      return;
    }

    let closed = false;
    let ws: WebSocket | null = null;
    let selfId: string | null = null;
    let reconnectTimer: number | null = null;
    let bc: BroadcastChannel | null = null;
    const localTabs = new Set<string>(['self']);

    const updateOpenChannelsCount = () => {
      let open = 0;
      for (const dc of dataChannelsRef.current.values()) {
        if (dc.readyState === 'open') open += 1;
      }
      setWebrtcPeers(open);
    };

    const cleanupPeer = (remoteId: string) => {
      const dc = dataChannelsRef.current.get(remoteId);
      if (dc) {
        try {
          dc.close();
        } catch {
          // ignore
        }
        dataChannelsRef.current.delete(remoteId);
      }
      const pc = peersRef.current.get(remoteId);
      if (pc) {
        try {
          pc.close();
        } catch {
          // ignore
        }
        peersRef.current.delete(remoteId);
      }
      updateOpenChannelsCount();
    };

    const cleanupAllPeers = () => {
      for (const id of Array.from(peersRef.current.keys())) {
        cleanupPeer(id);
      }
    };

    const createPeerConnection = (remoteId: string, initiator: boolean) => {
      if (peersRef.current.has(remoteId) || typeof RTCPeerConnection === 'undefined') {
        return peersRef.current.get(remoteId) || null;
      }

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peersRef.current.set(remoteId, pc);

      const bindDataChannel = (dc: RTCDataChannel) => {
        dataChannelsRef.current.set(remoteId, dc);
        dc.onopen = () => {
          updateOpenChannelsCount();
          try {
            dc.send(JSON.stringify({ kind: 'presence', room: roomKey }));
          } catch {
            // ignore
          }
        };
        dc.onclose = () => updateOpenChannelsCount();
        dc.onerror = () => updateOpenChannelsCount();
      };

      if (initiator) {
        const dc = pc.createDataChannel('auradth-presence', { ordered: false });
        bindDataChannel(dc);
      } else {
        pc.ondatachannel = (event) => {
          bindDataChannel(event.channel);
        };
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && ws && ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'signal',
              target: remoteId,
              payload: { candidate: event.candidate.toJSON() },
            })
          );
        }
      };

      pc.onconnectionstatechange = () => {
        if (
          pc.connectionState === 'failed' ||
          pc.connectionState === 'closed' ||
          pc.connectionState === 'disconnected'
        ) {
          cleanupPeer(remoteId);
        }
      };

      if (initiator) {
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer))
          .then(() => {
            if (ws && ws.readyState === WebSocket.OPEN && pc.localDescription) {
              ws.send(
                JSON.stringify({
                  type: 'signal',
                  target: remoteId,
                  payload: { sdp: pc.localDescription },
                })
              );
            }
          })
          .catch(() => {});
      }

      return pc;
    };

    const startBroadcastPresence = () => {
      if (typeof BroadcastChannel === 'undefined') return;
      const tabId = `tab_${Math.random().toString(36).slice(2, 10)}`;
      try {
        bc = new BroadcastChannel(`auradth_room_${roomKey}`);
        bc.onmessage = (ev) => {
          const d = ev.data as { type?: string; tabId?: string } | null;
          if (!d?.tabId || d.tabId === tabId) return;
          if (d.type === 'ping') {
            localTabs.add(d.tabId);
            bc?.postMessage({ type: 'pong', tabId });
          } else if (d.type === 'pong') {
            localTabs.add(d.tabId);
          } else if (d.type === 'leave') {
            localTabs.delete(d.tabId);
          }
          setServerCount(Math.max(1, localTabs.size));
        };
        bc.postMessage({ type: 'ping', tabId });
      } catch {
        // ignore BroadcastChannel errors
      }
    };

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws/signal`;
      ws = new WebSocket(url);

      ws.onopen = () => {
        ws?.send(JSON.stringify({ type: 'join', room: roomKey }));
      };

      ws.onmessage = async (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as SignalMessage;
          if (msg.type === 'welcome' && msg.peerId) {
            selfId = msg.peerId;
          } else if (msg.type === 'room:peers') {
            if (typeof msg.count === 'number') {
              setServerCount(Math.max(1, msg.count));
            }
            const others = (msg.peers || []).filter((id) => id !== selfId);
            for (const remoteId of others.slice(0, 12)) {
              if (selfId && selfId < remoteId) {
                createPeerConnection(remoteId, true);
              }
            }
          } else if (msg.type === 'peer:joined' && msg.peerId) {
            if (typeof msg.count === 'number') {
              setServerCount(Math.max(1, msg.count));
            }
            if (selfId && selfId < msg.peerId && peersRef.current.size < 12) {
              createPeerConnection(msg.peerId, true);
            }
          } else if (msg.type === 'peer:left' && msg.peerId) {
            if (typeof msg.count === 'number') {
              setServerCount(Math.max(1, msg.count));
            }
            cleanupPeer(msg.peerId);
          } else if (msg.type === 'signal' && msg.from && msg.payload) {
            const remoteId = msg.from;
            const pc = createPeerConnection(remoteId, false);
            if (!pc) return;
            if (msg.payload.sdp) {
              await pc.setRemoteDescription(new RTCSessionDescription(msg.payload.sdp));
              if (msg.payload.sdp.type === 'offer') {
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                if (ws && ws.readyState === WebSocket.OPEN && pc.localDescription) {
                  ws.send(
                    JSON.stringify({
                      type: 'signal',
                      target: remoteId,
                      payload: { sdp: pc.localDescription },
                    })
                  );
                }
              }
            } else if (msg.payload.candidate) {
              await pc.addIceCandidate(new RTCIceCandidate(msg.payload.candidate));
            }
          }
        } catch {
          // Ignore malformed signaling messages
        }
      };

      ws.onclose = () => {
        cleanupAllPeers();
        if (!closed && selfId) {
          reconnectTimer = window.setTimeout(connect, 4000);
        }
      };
    };

    // Only attempt WebSocket signaling when the backend advertises ws: true
    fetch('/api/health', { headers: { Accept: 'application/json' } })
      .then((res) => {
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok || !ct.includes('application/json')) return null;
        return res.json() as Promise<{ ws?: boolean }>;
      })
      .then((health) => {
        if (closed) return;
        if (health?.ws) {
          connect();
        } else {
          startBroadcastPresence();
        }
      })
      .catch(() => {
        if (!closed) startBroadcastPresence();
      });

    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      cleanupAllPeers();
      if (bc) {
        try {
          bc.close();
        } catch {
          // ignore
        }
      }
      if (ws) {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
    };
  }, [roomKey]);

  return {
    viewerCount: Math.max(serverCount, webrtcPeers + 1),
    webrtcPeers,
  };
}
