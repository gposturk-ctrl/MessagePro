import { useEffect } from 'react';
import { MessageSquareDashed, ShieldCheck, Sparkles } from 'lucide-react';
import Rail from './components/Rail.jsx';
import ChatList from './components/ChatList.jsx';
import ChatWindow from './components/ChatWindow.jsx';
import DetailsPanel from './components/DetailsPanel.jsx';
import StatusPane from './components/StatusPane.jsx';
import StarredPane from './components/StarredPane.jsx';
import SettingsPane from './components/SettingsPane.jsx';
import AuthScreen from './components/AuthScreen.jsx';
import CallOverlay from './components/CallOverlay.jsx';
import Toasts from './components/Toasts.jsx';
import { useApp } from './state.jsx';

function Splash() {
  return (
    <div className="splash">
      <div className="splash-mark">
        <Sparkles size={26} />
      </div>
      <h1 className="serif">MessagePro</h1>
      <p>Gesprekken in stijl — even geduld…</p>
      <span className="splash-bar" />
    </div>
  );
}

export default function App() {
  const { booting, me, view, activeChatId, activeChat, detailsOpen } = useApp();

  useEffect(() => {
    document.title = me ? `MessagePro · ${me.name}` : 'MessagePro — luxe chatplatform';
  }, [me]);

  if (booting) return <Splash />;
  if (!me) {
    return (
      <>
        <AuthScreen />
        <Toasts />
      </>
    );
  }

  return (
    <>
      <div className={`app-shell view-${view} ${activeChatId ? 'chat-open' : ''} ${detailsOpen && activeChat ? 'details-open' : ''}`}>
        <Rail />

        <div className="list-column">
          {view === 'chats' ? <ChatList /> : null}
          {view === 'status' ? <StatusPane /> : null}
          {view === 'starred' ? <StarredPane /> : null}
          {view === 'settings' ? <SettingsPane /> : null}
        </div>

        <main className="chat-pane">
          {activeChat ? (
            <ChatWindow />
          ) : (
            <div className="chat-empty">
              <div className="chat-empty-inner">
                <div className="chat-empty-mark">
                  <MessageSquareDashed size={30} />
                </div>
                <h2 className="serif">Kies een gesprek</h2>
                <p>
                  Selecteer een chat links, of start een nieuw gesprek. Berichten worden direct bezorgd —
                  met typen-indicator, leesbevestigingen en media.
                </p>
                <p className="chat-empty-foot">
                  <ShieldCheck size={14} /> Je sessie is privé en versleuteld met een bearer-token.
                </p>
              </div>
            </div>
          )}
        </main>

        {detailsOpen && activeChat ? <DetailsPanel /> : null}
      </div>

      <CallOverlay />
      <Toasts />
    </>
  );
}
