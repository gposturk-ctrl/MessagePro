import { useEffect, useRef, useState } from 'react';
import { FileText, Image as ImageIcon, Mic, Paperclip, Send, Smile, Square, X } from 'lucide-react';
import EmojiPicker from './EmojiPicker.jsx';
import { useApp } from '../state.jsx';
import { formatDuration } from '../lib/time.js';

export default function Composer({ chat, replyTo, onCancelReply }) {
  const { me, settings, sendMessage, uploadAndSend, emitTyping, uploading, notify, composerPrefill, setComposerPrefill } =
    useApp();
  const [text, setText] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [recording, setRecording] = useState(null);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const areaRef = useRef(null);
  const photoRef = useRef(null);
  const docRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const streamRef = useRef(null);
  const typingRef = useRef(0);
  const cancelledRef = useRef(false);

  const isUploading = Boolean(uploading[chat.id]);

  useEffect(() => {
    setText('');
    setEmojiOpen(false);
    setAttachOpen(false);
  }, [chat.id]);

  useEffect(() => {
    if (!composerPrefill) return;
    setText((prev) => (prev ? `${prev} ${composerPrefill}` : composerPrefill));
    setComposerPrefill('');
    areaRef.current?.focus();
  }, [composerPrefill, setComposerPrefill]);

  useEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    area.style.height = 'auto';
    area.style.height = `${Math.min(area.scrollHeight, 160)}px`;
  }, [text]);

  useEffect(() => {
    if (!emojiOpen && !attachOpen) return undefined;
    const close = () => {
      setEmojiOpen(false);
      setAttachOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [emojiOpen, attachOpen]);

  useEffect(() => {
    if (!recording) return undefined;
    const timer = window.setInterval(() => setRecordSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  const ping = () => {
    const now = Date.now();
    if (now - typingRef.current > 1800) {
      typingRef.current = now;
      emitTyping(chat.id, true);
    }
    window.clearTimeout(ping.timer);
    ping.timer = window.setTimeout(() => emitTyping(chat.id, false), 2200);
  };

  const submit = async () => {
    const value = text.trim();
    if (!value || isUploading) return;
    setText('');
    emitTyping(chat.id, false);
    try {
      await sendMessage(chat.id, { text: value, replyTo: replyTo?.id || null });
      onCancelReply?.();
    } catch (error) {
      notify(error.message || 'Bericht kon niet worden verzonden.', 'error');
      setText(value);
    }
  };

  const onKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && settings.sendOnEnter) {
      event.preventDefault();
      submit();
    }
  };

  const sendFiles = async (files) => {
    const list = [...(files || [])];
    if (!list.length) return;
    setAttachOpen(false);
    for (const file of list) {
      if (file.size > 25 * 1024 * 1024) {
        notify(`${file.name} is groter dan 25 MB.`, 'error');
        continue;
      }
      try {
        await uploadAndSend(chat.id, file, { replyTo: replyTo?.id || null });
        onCancelReply?.();
      } catch (error) {
        notify(error.message || 'Uploaden mislukt.', 'error');
      }
    }
  };

  const onPaste = (event) => {
    const files = [...(event.clipboardData?.files || [])];
    if (files.length) {
      event.preventDefault();
      sendFiles(files);
    }
  };

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      notify('Spraakberichten worden niet ondersteund in deze browser.', 'error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      cancelledRef.current = false;
      setRecordSeconds(0);

      recorder.ondataavailable = (event) => {
        if (event.data.size) chunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const seconds = recordSeconds;
        setRecording(null);
        setRecordSeconds(0);
        if (cancelledRef.current) return;
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (!blob.size) return;
        const file = new File([blob], `spraakbericht-${Date.now()}.webm`, { type: blob.type });
        try {
          await uploadAndSend(chat.id, file, { duration: seconds, voice: true, replyTo: replyTo?.id || null });
          onCancelReply?.();
        } catch (error) {
          notify(error.message || 'Spraakbericht versturen mislukt.', 'error');
        }
      };

      recorder.start();
      setRecording({ startedAt: Date.now() });
    } catch {
      notify('Geen toegang tot de microfoon. Controleer je browserrechten.', 'error');
    }
  };

  const stopRecording = (cancel) => {
    cancelledRef.current = cancel;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    else {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      setRecording(null);
      setRecordSeconds(0);
    }
  };

  const hasText = text.trim().length > 0;

  return (
    <footer className="composer">
      {replyTo ? (
        <div className="reply-bar">
          <div className="reply-bar-body">
            <span className="reply-bar-title">
              Antwoorden aan {replyTo.senderId === me?.id ? 'jezelf' : 'deelnemer'}
            </span>
            <span className="reply-bar-text truncate">
              {replyTo.text || (replyTo.type === 'image' ? '📷 Foto' : replyTo.type === 'audio' ? '🎙️ Spraakbericht' : '📎 Bijlage')}
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={onCancelReply} aria-label="Antwoord annuleren">
            <X size={16} />
          </button>
        </div>
      ) : null}

      {isUploading ? (
        <div className="upload-strip">
          <span className="spin" /> Bijlage uploaden…
        </div>
      ) : null}

      {recording ? (
        <div className="recording-bar">
          <span className="rec-dot" />
          <span className="rec-label">Opnemen… {formatDuration(recordSeconds)}</span>
          <div className="rec-actions">
            <button type="button" className="btn ghost sm" onClick={() => stopRecording(true)}>
              <Trash2 size={15} /> Annuleren
            </button>
            <button type="button" className="btn primary sm" onClick={() => stopRecording(false)}>
              <Square size={14} /> Versturen
            </button>
          </div>
        </div>
      ) : null}

      <div className="composer-inner" onPaste={onPaste}>
        <div className="composer-left">
          <button
            type="button"
            className={`icon-btn ${emojiOpen ? 'active' : ''}`}
            onMouseDown={(event) => event.stopPropagation()}
            onClick={() => {
              setEmojiOpen((value) => !value);
              setAttachOpen(false);
            }}
            aria-label="Emoji"
            title="Emoji"
          >
            <Smile size={20} />
          </button>
          <button
            type="button"
            className={`icon-btn ${attachOpen ? 'active' : ''}`}
            onMouseDown={(event) => event.stopPropagation()}
            onClick={() => {
              setAttachOpen((value) => !value);
              setEmojiOpen(false);
            }}
            aria-label="Bijlage"
            title="Bijlage"
          >
            <Paperclip size={20} />
          </button>
        </div>

        <textarea
          ref={areaRef}
          className="composer-input"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            ping();
          }}
          onKeyDown={onKeyDown}
          placeholder={`Bericht aan ${chat.name}`}
          rows={1}
          aria-label="Bericht"
        />

        {hasText ? (
          <button type="button" className="send-btn" onClick={submit} aria-label="Versturen" title="Versturen">
            <Send size={19} />
          </button>
        ) : (
          <button
            type="button"
            className={`send-btn mic ${recording ? 'recording' : ''}`}
            onClick={recording ? () => stopRecording(false) : startRecording}
            aria-label="Spraakbericht"
            title="Spraakbericht"
          >
            <Mic size={19} />
          </button>
        )}

        {emojiOpen ? (
          <div className="emoji-anchor" onMouseDown={(event) => event.stopPropagation()}>
            <EmojiPicker
              onPick={(emoji) => {
                setText((value) => value + emoji);
                areaRef.current?.focus();
              }}
            />
          </div>
        ) : null}

        {attachOpen ? (
          <div className="attach-menu glass" onMouseDown={(event) => event.stopPropagation()}>
            <button type="button" onClick={() => photoRef.current?.click()}>
              <span className="attach-item-icon photo">
                <ImageIcon size={17} />
              </span>
              <span>
                <strong>Foto of video</strong>
                <em>Afbeeldingen en clips tot 25 MB</em>
              </span>
            </button>
            <button type="button" onClick={() => docRef.current?.click()}>
              <span className="attach-item-icon doc">
                <FileText size={17} />
              </span>
              <span>
                <strong>Document</strong>
                <em>PDF, Word, zip en meer</em>
              </span>
            </button>
          </div>
        ) : null}
      </div>

      <input
        ref={photoRef}
        type="file"
        accept="image/*,video/*"
        multiple
        hidden
        onChange={(event) => {
          sendFiles(event.target.files);
          event.target.value = '';
        }}
      />
      <input
        ref={docRef}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          sendFiles(event.target.files);
          event.target.value = '';
        }}
      />
    </footer>
  );
}
