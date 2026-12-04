import { createContext, useContext, useEffect, useState, useRef } from 'react';
import { io } from 'socket.io-client';
import { auth, isFirebaseConfigured, onAuthStateChanged, signOutUser } from '../utils/firebase';
import { sounds } from '../utils/audio';

const SocketContext = createContext(null);

export const SocketProvider = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(isFirebaseConfigured);
  const [user, setUser] = useState(null);

  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [gameState, setGameState] = useState(null);
  const [publicRooms, setPublicRooms] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [reactions, setReactions] = useState([]);
  const [errorMessage, setErrorMessage] = useState(null);
  const [noticeMessage, setNoticeMessage] = useState(null);
  const [adminUsers, setAdminUsers] = useState([]);
  const [adminMessage, setAdminMessage] = useState(null);
  const [loanPlayers, setLoanPlayers] = useState([]);
  const [incomingLoanRequests, setIncomingLoanRequests] = useState([]);
  const [loanStatusMessage, setLoanStatusMessage] = useState(null);
  const [topupConfig, setTopupConfig] = useState({
    qrImage: null,
    coinsPerRupee: 1000,
    payeeName: 'Shantanu',
    updatedAt: null
  });
  const [topupRequests, setTopupRequests] = useState([]);
  const [topupStatusMessage, setTopupStatusMessage] = useState(null);
  const [persistenceStatus, setPersistenceStatus] = useState(null);
  const [muted, setMuted] = useState(false);

  const prevTurnRef = useRef(null);
  const prevRoundRef = useRef(null);
  const prevPotRef = useRef(0);
  const userRef = useRef(user);
  userRef.current = user;

  // Watch Firebase Google Authentication state
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setAuthLoading(false);
      return;
    }

    // Safety timeout so UI never hangs on loading spinner if auth check is slow
    const fallbackTimer = setTimeout(() => {
      setAuthLoading(false);
    }, 2500);

    const unsubscribe = onAuthStateChanged(
      auth,
      (fbUser) => {
        clearTimeout(fallbackTimer);
        setFirebaseUser(fbUser);
        setAuthLoading(false);
        if (!fbUser) {
          setUser(null);
          setGameState(null);
          setPublicRooms([]);
          setChatMessages([]);
          setReactions([]);
          setAdminUsers([]);
        }
      },
      () => {
        clearTimeout(fallbackTimer);
        setAuthLoading(false);
      }
    );

    return () => {
      clearTimeout(fallbackTimer);
      unsubscribe();
    };
  }, []);

  // Initialize authenticated Socket.IO connection whenever Firebase user signs in
  useEffect(() => {
    if (!firebaseUser) {
      return;
    }

    let activeSocket = null;
    let cancelled = false;

    const connectSocket = async () => {
      try {
        const token = await firebaseUser.getIdToken();
        if (cancelled) return;

        const serverUrl = import.meta.env.VITE_SERVER_URL || window.location.origin;

        const s = io(serverUrl, {
          auth: { token },
          reconnectionAttempts: 10,
          reconnectionDelay: 1000,
          autoConnect: true
        });
        activeSocket = s;

        s.on('connect', () => {
          setConnected(true);
          s.emit('lobby:get_rooms');
        });

        s.on('disconnect', () => {
          setConnected(false);
        });

        s.on('connect_error', async (err) => {
          setConnected(false);
          if (err.message?.toLowerCase().includes('token') || err.message?.toLowerCase().includes('auth')) {
            try {
              const freshToken = await firebaseUser.getIdToken(true);
              s.auth = { token: freshToken };
            } catch (e) {
              // ignore
            }
          }
          setErrorMessage(err.message || 'Connection failed');
          setTimeout(() => setErrorMessage(null), 5000);
        });

        s.on('auth:profile', (profile) => {
          if (profile) {
            setUser({ ...profile, id: profile.uid });
          }
        });

        s.on('lobby:room_list', (rooms) => {
          setPublicRooms(rooms);
        });

        const handleStateUpdate = (state) => {
          const currentUser = userRef.current;
          setGameState(state);

          if (state.pot > prevPotRef.current && state.roundState === 'PLAYING') {
            sounds.playChip();
          }
          prevPotRef.current = state.pot || 0;

          if (currentUser && state.currentTurnPlayerId === currentUser.id && prevTurnRef.current !== currentUser.id) {
            sounds.playTurnAlert();
          }
          prevTurnRef.current = state.currentTurnPlayerId;

          if (currentUser && state.roundState === 'SHOWDOWN' && prevRoundRef.current !== 'SHOWDOWN') {
            const selfWon = state.players.some(p => p.id === currentUser.id && p.isWinner);
            if (selfWon) {
              sounds.playWin();
            }
          }
          prevRoundRef.current = state.roundState;

          if (currentUser && !state.isPracticeMode) {
            const self = state.players.find(p => p.id === currentUser.id);
            if (self) {
              setUser((u) => (u ? { ...u, chips: self.chips } : u));
            }
          }
        };

        s.on('game:state', handleStateUpdate);
        s.on('game:round_ended', handleStateUpdate);
        s.on('game:round_started', handleStateUpdate);
        s.on('room:player_left', handleStateUpdate);

        s.on('chat:message', (msg) => {
          setChatMessages(prev => [...prev.slice(-40), msg]);
        });

        s.on('chat:reaction', (reaction) => {
          setReactions(prev => [...prev, reaction]);
          setTimeout(() => {
            setReactions(prev => prev.filter(r => r.timestamp !== reaction.timestamp));
          }, 3000);
        });

        s.on('game:error', (err) => {
          setErrorMessage(err.message);
          setTimeout(() => setErrorMessage(null), 4000);
        });

        s.on('admin:users_list', (list) => {
          setAdminUsers(list || []);
        });

        s.on('admin:action_success', (data) => {
          setAdminMessage(data.message);
          setTimeout(() => setAdminMessage(null), 3500);
        });

        s.on('admin:coins_received', (data) => {
          sounds.playWin();
          setNoticeMessage(data.message);
          setTimeout(() => setNoticeMessage(null), 5000);
        });

        s.on('topup:config', (config) => {
          if (config) {
            setTopupConfig(config);
          }
        });

        s.on('topup:request_sent', (data) => {
          setTopupStatusMessage(data.message);
          setTimeout(() => setTopupStatusMessage(null), 5000);
        });

        s.on('admin:topup_requests', (list) => {
          setTopupRequests(list || []);
        });

        s.on('admin:persistence_status', (status) => {
          setPersistenceStatus(status || null);
        });

        s.on('admin:new_topup_claim', (claim) => {
          sounds.playTurnAlert();
          setNoticeMessage(`${claim.name} reported paying ₹${claim.rupees} for 🪙 ${claim.coins.toLocaleString()} coins.`);
          setTimeout(() => setNoticeMessage(null), 6000);
        });

        s.on('loan:players_list', (list) => {
          setLoanPlayers(list || []);
        });

        s.on('loan:incoming_request', (reqObj) => {
          sounds.playTurnAlert();
          setIncomingLoanRequests((prev) =>
            prev.some((r) => r.id === reqObj.id) ? prev : [...prev, reqObj]
          );
        });

        s.on('loan:request_closed', ({ requestId }) => {
          setIncomingLoanRequests((prev) => prev.filter((r) => r.id !== requestId));
        });

        s.on('loan:request_sent', (data) => {
          setLoanStatusMessage(data.message);
          setTimeout(() => setLoanStatusMessage(null), 3500);
        });

        s.on('loan:resolved', (data) => {
          if (data.accepted) {
            if (data.type === 'received') {
              sounds.playWin();
            } else {
              sounds.playChip();
            }
            setNoticeMessage(data.message);
            setTimeout(() => setNoticeMessage(null), 5000);
          } else {
            setErrorMessage(data.message);
            setTimeout(() => setErrorMessage(null), 4000);
          }
        });

        s.on('room:kicked', (data) => {
          alert(data.message || 'You were kicked from the room.');
          setGameState(null);
          setChatMessages([]);
          setReactions([]);
          s.emit('lobby:get_rooms');
        });

        s.on('room:left', () => {
          setGameState(null);
          setChatMessages([]);
          setReactions([]);
          s.emit('lobby:get_rooms');
        });

        setSocket(s);
      } catch (err) {
        setErrorMessage(err.message || 'Failed to authenticate session');
      }
    };

    connectSocket();

    return () => {
      cancelled = true;
      if (activeSocket) {
        activeSocket.disconnect();
      }
      setSocket(null);
      setConnected(false);
    };
  }, [firebaseUser]);

  const toggleSound = () => {
    const isMuted = sounds.toggleMute();
    setMuted(isMuted);
  };

  const updateProfile = (name, avatar, customPhoto) => {
    if (socket && userRef.current) {
      socket.emit('user:update_profile', { name, avatar, customPhoto });
    }
  };

  const claimDailyTopup = () => {
    if (socket && userRef.current) {
      socket.emit('user:claim_topup');
    }
  };

  const leaveRoom = () => {
    if (socket && userRef.current) {
      socket.emit('room:leave');
      socket.emit('lobby:get_rooms');
      socket.emit('user:get_profile');
    }
    setGameState(null);
    setChatMessages([]);
    setReactions([]);
  };

  const signOut = async () => {
    leaveRoom();
    setLoanPlayers([]);
    setIncomingLoanRequests([]);
    setLoanStatusMessage(null);
    await signOutUser();
  };

  const fetchLoanPlayers = () => {
    if (socket && userRef.current) {
      socket.emit('loan:get_players');
    }
  };

  const requestLoanCoins = (targetUid, amount) => {
    if (socket && userRef.current) {
      socket.emit('loan:request', { targetUid, amount: Number(amount) });
    }
  };

  const respondLoanRequest = (requestId, accepted, blockSender = false) => {
    if (socket && userRef.current) {
      socket.emit('loan:respond', { requestId, accepted, blockSender });
    }
    setIncomingLoanRequests((prev) => prev.filter((r) => r.id !== requestId));
  };

  const toggleLoanBlock = (targetUid, blocked) => {
    if (socket && userRef.current) {
      socket.emit('loan:toggle_block', { targetUid, blocked });
    }
  };

  const updateTopupQr = (qrImage) => {
    if (socket && userRef.current) {
      socket.emit('admin:update_topup_qr', { qrImage });
    }
  };

  const submitTopupPayment = (rupees, note = '') => {
    if (socket && userRef.current) {
      socket.emit('topup:submit_payment', { rupees: Number(rupees), note });
    }
  };

  const resolveTopupRequest = (requestId, approved, blockUser = false) => {
    if (socket && userRef.current) {
      socket.emit('admin:resolve_topup_request', { requestId, approved, blockUser });
    }
  };

  const toggleTopupBlock = (targetUid, blocked) => {
    if (socket && userRef.current) {
      socket.emit('admin:toggle_topup_block', { targetUid, blocked });
    }
  };

  return (
    <SocketContext.Provider value={{
      firebaseUser,
      authLoading,
      socket,
      connected,
      user,
      setUser,
      updateProfile,
      claimDailyTopup,
      leaveRoom,
      signOut,
      fetchLoanPlayers,
      requestLoanCoins,
      respondLoanRequest,
      toggleLoanBlock,
      gameState,
      publicRooms,
      chatMessages,
      reactions,
      errorMessage,
      noticeMessage,
      adminUsers,
      adminMessage,
      loanPlayers,
      incomingLoanRequests,
      loanStatusMessage,
      topupConfig,
      topupRequests,
      topupStatusMessage,
      persistenceStatus,
      updateTopupQr,
      submitTopupPayment,
      resolveTopupRequest,
      toggleTopupBlock,
      muted,
      toggleSound
    }}>
      {children}
    </SocketContext.Provider>
  );
};

export const useGame = () => useContext(SocketContext);
