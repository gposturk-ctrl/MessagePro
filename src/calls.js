import { useCallback, useRef, useState } from 'react';

const ICE_SERVERS = {
  iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ],
};

const newId = () =>
  globalThis.crypto?.randomUUID?.() || `call_${Date.now()}_${Math.random().toString(16).slice(2)}`;

/**
 * WebRTC 1-op-1 audio/videobellen met Socket.IO als signaleringskanaal.
 * Retourneert de gespreksstatus plus handlers die de socket-laag aanroept.
 */
export function useCallManager(socketRef, notify) {
  const [call, setCall] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [mediaError, setMediaError] = useState(null);

  const callRef = useRef(null);
  const pcRef = useRef(null);
  const localRef = useRef(null);
  const pendingCandidates = useRef([]);

  const applyCall = useCallback((next) => {
    const value = typeof next === 'function' ? next(callRef.current) : next;
    callRef.current = value;
    setCall(value);
    return value;
  }, []);

  const teardown = useCallback(() => {
    if (pcRef.current) {
      try {
        pcRef.current.ontrack = null;
        pcRef.current.onicecandidate = null;
        pcRef.current.close();
      } catch {
        /* al gesloten */
      }
      pcRef.current = null;
    }
    if (localRef.current) {
      localRef.current.getTracks().forEach((track) => track.stop());
      localRef.current = null;
    }
    pendingCandidates.current = [];
    setLocalStream(null);
    setRemoteStream(null);
  }, []);

  const cleanup = useCallback(() => {
    teardown();
    applyCall(null);
  }, [teardown, applyCall]);

  const getMedia = useCallback(
    async (media) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Deze browser ondersteunt geen microfoon- of cameratoegang.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video:
          media === 'video'
            ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }
            : false,
      });
      localRef.current = stream;
      setLocalStream(stream);
      setMediaError(null);
      return stream;
    },
    [],
  );

  const createPeer = useCallback(
    (peerId, callId) => {
      const pc = new RTCPeerConnection(ICE_SERVERS);
      pcRef.current = pc;

      if (localRef.current) {
        localRef.current.getTracks().forEach((track) => pc.addTrack(track, localRef.current));
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socketRef.current?.emit('call:signal', {
            toUserId: peerId,
            callId,
            data: { candidate: event.candidate },
          });
        }
      };

      pc.ontrack = (event) => {
        setRemoteStream(event.streams[0]);
        applyCall((current) => (current ? { ...current, status: 'active', startedAt: current.startedAt || Date.now() } : current));
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') {
          notify('De verbinding is verbroken.', 'error');
          socketRef.current?.emit('call:end', { toUserId: peerId, callId });
          cleanup();
        }
      };

      return pc;
    },
    [applyCall, cleanup, notify, socketRef],
  );

  const startCall = useCallback(
    async ({ peer, media = 'audio', chatId = null }) => {
      if (!peer?.id) return;
      if (callRef.current) {
        notify('Je bent al in gesprek.', 'error');
        return;
      }
      const callId = newId();
      try {
        await getMedia(media);
      } catch (err) {
        setMediaError(err.message);
        notify(err.message || 'Geen toegang tot microfoon of camera.', 'error');
        return;
      }
      applyCall({
        callId,
        peer,
        media,
        chatId,
        direction: 'out',
        status: 'ringing',
        muted: false,
        camOff: media !== 'video',
        startedAt: null,
      });
      socketRef.current?.emit('call:invite', { toUserId: peer.id, callId, media, chatId });
    },
    [applyCall, getMedia, notify, socketRef],
  );

  const acceptCall = useCallback(async () => {
    const current = callRef.current;
    if (!current) return;
    try {
      await getMedia(current.media);
    } catch (err) {
      setMediaError(err.message);
      notify(err.message || 'Geen toegang tot microfoon of camera.', 'error');
      socketRef.current?.emit('call:decline', { toUserId: current.peer.id, callId: current.callId });
      cleanup();
      return;
    }
    applyCall((prev) => ({ ...prev, status: 'connecting' }));
    createPeer(current.peer.id, current.callId);
    socketRef.current?.emit('call:accept', { toUserId: current.peer.id, callId: current.callId });
  }, [applyCall, cleanup, createPeer, getMedia, notify, socketRef]);

  const declineCall = useCallback(() => {
    const current = callRef.current;
    if (current) socketRef.current?.emit('call:decline', { toUserId: current.peer.id, callId: current.callId });
    cleanup();
  }, [cleanup, socketRef]);

  const endCall = useCallback(() => {
    const current = callRef.current;
    if (current) socketRef.current?.emit('call:end', { toUserId: current.peer.id, callId: current.callId });
    cleanup();
  }, [cleanup, socketRef]);

  const toggleMute = useCallback(() => {
    const stream = localRef.current;
    if (!stream) return;
    const audio = stream.getAudioTracks()[0];
    if (!audio) return;
    audio.enabled = !audio.enabled;
    applyCall((prev) => (prev ? { ...prev, muted: !audio.enabled } : prev));
  }, [applyCall]);

  const toggleCamera = useCallback(() => {
    const stream = localRef.current;
    if (!stream) return;
    const video = stream.getVideoTracks()[0];
    if (!video) return;
    video.enabled = !video.enabled;
    applyCall((prev) => (prev ? { ...prev, camOff: !video.enabled } : prev));
  }, [applyCall]);

  const handlers = {
    incoming: useCallback(
      (payload) => {
        if (callRef.current) {
          socketRef.current?.emit('call:busy', { toUserId: payload.fromUserId, callId: payload.callId });
          return;
        }
        applyCall({
          callId: payload.callId,
          peer: payload.from,
          media: payload.media,
          chatId: payload.chatId,
          direction: 'in',
          status: 'ringing',
          muted: false,
          camOff: true,
          startedAt: null,
        });
      },
      [applyCall, socketRef],
    ),

    accepted: useCallback(
      async ({ callId, fromUserId }) => {
        const current = callRef.current;
        if (!current || current.callId !== callId) return;
        applyCall((prev) => ({ ...prev, status: 'connecting' }));
        const pc = createPeer(fromUserId, callId);
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socketRef.current?.emit('call:signal', {
            toUserId: fromUserId,
            callId,
            data: { type: 'offer', sdp: pc.localDescription.sdp },
          });
        } catch (err) {
          notify('Oproep kon niet worden opgezet.', 'error');
          cleanup();
        }
      },
      [applyCall, cleanup, createPeer, notify, socketRef],
    ),

    declined: useCallback(() => {
      notify('Oproep geweigerd.');
      cleanup();
    }, [cleanup, notify]),

    busy: useCallback(() => {
      notify('Contact is in gesprek.');
      cleanup();
    }, [cleanup, notify]),

    unavailable: useCallback(() => {
      notify('Contact is niet online.', 'error');
      cleanup();
    }, [cleanup, notify]),

    ended: useCallback(() => {
      cleanup();
    }, [cleanup]),

    signal: useCallback(
      async ({ callId, fromUserId, data }) => {
        const current = callRef.current;
        if (!current || current.callId !== callId || !data) return;
        let pc = pcRef.current;
        try {
          if (data.type === 'offer') {
            if (!pc) pc = createPeer(fromUserId, callId);
            await pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp: data.sdp }));
            for (const candidate of pendingCandidates.current) {
              await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
            }
            pendingCandidates.current = [];
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socketRef.current?.emit('call:signal', {
              toUserId: fromUserId,
              callId,
              data: { type: 'answer', sdp: pc.localDescription.sdp },
            });
            return;
          }
          if (data.type === 'answer' && pc) {
            await pc.setRemoteDescription(new RTCSessionDescription({ type: 'answer', sdp: data.sdp }));
            for (const candidate of pendingCandidates.current) {
              await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
            }
            pendingCandidates.current = [];
            return;
          }
          if (data.candidate) {
            if (pc && pc.remoteDescription) await pc.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {});
            else pendingCandidates.current.push(data.candidate);
          }
        } catch (err) {
          notify('Verbindingsfout tijdens het gesprek.', 'error');
        }
      },
      [createPeer, notify, socketRef],
    ),
  };

  return {
    call,
    localStream,
    remoteStream,
    mediaError,
    startCall,
    acceptCall,
    declineCall,
    endCall,
    toggleMute,
    toggleCamera,
    handlers,
  };
}
