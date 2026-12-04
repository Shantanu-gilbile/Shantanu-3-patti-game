import React, { useEffect } from 'react';
import { useGame } from './context/GameContext';
import { Lobby } from './components/Lobby';
import { Table } from './components/Table';
import { LoginScreen } from './components/LoginScreen';
import { IncomingLoanModal } from './components/IncomingLoanModal';

function App() {
  const {
    firebaseUser,
    authLoading,
    socket,
    user,
    gameState,
    connected,
    leaveRoom,
    signOut,
    errorMessage
  } = useGame();

  // Check URL parameters for direct room join (e.g. ?room=ABCD12)
  useEffect(() => {
    if (socket && connected && user && !gameState) {
      const params = new URLSearchParams(window.location.search);
      const roomParam = params.get('room');
      if (roomParam) {
        socket.emit('room:join', {
          roomId: roomParam.toUpperCase()
        });
      }
    }
  }, [socket, connected, user]);

  const handleCreateRoom = ({ name, isPrivate, config, botCount = 0, autoStart = false }) => {
    socket.emit('room:create', {
      name,
      isPrivate,
      config,
      botCount,
      autoStart
    });
  };

  const handleJoinRoom = (roomId) => {
    socket.emit('room:join', {
      roomId: roomId.toUpperCase()
    });
  };

  const handleLeaveRoom = () => {
    leaveRoom();
    if (window.history.pushState) {
      window.history.pushState({}, document.title, window.location.pathname);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-300">
        <div className="w-8 h-8 border-4 border-amber-400 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-xs text-slate-400">Checking Google session...</p>
      </div>
    );
  }

  if (!firebaseUser) {
    return <LoginScreen />;
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-300 p-4 text-center">
        <div className="w-8 h-8 border-4 border-amber-400 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-sm font-semibold text-white mb-1">Loading your Teen Patti account...</p>
        <p className="text-xs text-slate-400 mb-4">{firebaseUser.email}</p>
        {errorMessage && (
          <div className="mb-4 max-w-md bg-rose-950/70 border border-rose-500/50 text-rose-200 text-xs px-4 py-2 rounded-xl">
            {errorMessage}
          </div>
        )}
        <button
          onClick={signOut}
          className="text-xs text-slate-400 hover:text-white underline"
        >
          Sign out and switch Google account
        </button>
      </div>
    );
  }

  return (
    <div className="w-full min-h-[100dvh] bg-slate-950 font-sans selection:bg-amber-500 selection:text-black">
      {gameState ? (
        <Table onLeaveRoom={handleLeaveRoom} />
      ) : (
        <Lobby onJoinRoom={handleJoinRoom} onCreateRoom={handleCreateRoom} />
      )}
      <IncomingLoanModal />
    </div>
  );
}

export default App;
