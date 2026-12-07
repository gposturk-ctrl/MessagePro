import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, PhoneOff, Video, VideoOff, Volume2 } from 'lucide-react';
import Avatar from './Avatar.jsx';
import { useApp } from '../state.jsx';

function useStream(node, stream) {
  useEffect(() => {
    if (!node) return;
    if (node.srcObject !== stream) node.srcObject = stream || null;
  }, [node, stream]);
}

export default function CallOverlay() {
  const { call, localStream, remoteStream, acceptCall, declineCall, endCall, toggleMute, toggleCamera, mediaError } =
    useApp();
  const remoteRef = useRef(null);
  const localRef = useRef(null);
  const [seconds, setSeconds] = useState(0);

  useStream(remoteRef, remoteStream);
  useStream(localRef, localStream);

  useEffect(() => {
    if (!call?.startedAt) {
      setSeconds(0);
      return undefined;
    }
    const timer = window.setInterval(() => {
      setSeconds(Math.max(0, Math.floor((Date.now() - call.startedAt) / 1000)));
    }, 500);
    return () => window.clearInterval(timer);
  }, [call?.startedAt]);

  if (!call) return null;

  const incoming = call.direction === 'in';
  const ringing = call.status === 'ringing';
  const isVideo = call.media === 'video';
  const label = incoming && ringing ? 'Inkomend gesprek' : call.status === 'active' ? 'In gesprek' : 'Verbinden…';
  const mmss = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <div className={`call-overlay ${isVideo ? 'video' : 'audio'}`} role="dialog" aria-modal="true">
      <div className="call-stage">
        {isVideo ? (
          <>
            <video ref={remoteRef} className="call-remote" autoPlay playsInline />
            <video ref={localRef} className="call-local" autoPlay playsInline muted />
          </>
        ) : (
          <div className="call-audio-stage">
            <div className="call-pulse" aria-hidden="true" />
            <Avatar name={call.peer?.name} src={call.peer?.avatar} size={124} />
          </div>
        )}
      </div>

      <div className="call-info">
        <h2 className="call-name serif">{call.peer?.name}</h2>
        <p className="call-status">
          {call.status === 'active' ? `${label} · ${mmss}` : label}
          {isVideo ? ' · video' : ' · audio'}
        </p>
        {mediaError ? <p className="call-warning">{mediaError}</p> : null}
      </div>

      <div className="call-controls">
        {incoming && ringing ? (
          <>
            <button type="button" className="call-btn danger" onClick={declineCall} aria-label="Weigeren">
              <PhoneOff size={22} />
              <span>Weigeren</span>
            </button>
            <button type="button" className="call-btn accept" onClick={acceptCall} aria-label="Aannemen">
              <Volume2 size={22} />
              <span>Aannemen</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={`call-btn ${call.muted ? 'muted' : ''}`}
              onClick={toggleMute}
              aria-label={call.muted ? 'Microfoon aan' : 'Microfoon uit'}
            >
              {call.muted ? <MicOff size={20} /> : <Mic size={20} />}
              <span>{call.muted ? 'Aan' : 'Stil'}</span>
            </button>
            {isVideo ? (
              <button
                type="button"
                className={`call-btn ${call.camOff ? 'muted' : ''}`}
                onClick={toggleCamera}
                aria-label={call.camOff ? 'Camera aan' : 'Camera uit'}
              >
                {call.camOff ? <VideoOff size={20} /> : <Video size={20} />}
                <span>{call.camOff ? 'Aan' : 'Uit'}</span>
              </button>
            ) : null}
            <button type="button" className="call-btn danger" onClick={endCall} aria-label="Ophangen">
              <PhoneOff size={20} />
              <span>Ophangen</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
