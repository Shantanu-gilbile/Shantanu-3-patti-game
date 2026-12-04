import React, { useState, useEffect, useRef } from 'react';
import { useGame } from '../context/GameContext';
import { AVATARS } from '../utils/userStorage';
import { AdminCoinsModal } from './AdminCoinsModal';
import { CoinShareModal } from './CoinShareModal';
import { Plus, Users, Lock, Unlock, Play, RefreshCw, Volume2, VolumeX, Gift, CheckCircle2, AlertCircle, Shield, LogOut, Coins, ArrowLeftRight, Camera, Trash2, Bot } from 'lucide-react';

function resizeImageToDataUrl(file, size = 160, quality = 0.82) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (PNG, JPG, WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export const Lobby = ({ onJoinRoom, onCreateRoom }) => {
  const {
    user,
    updateProfile,
    claimDailyTopup,
    signOut,
    publicRooms,
    socket,
    muted,
    toggleSound,
    errorMessage,
    noticeMessage
  } = useGame();

  const [name, setName] = useState(user.name);
  const [selectedAvatar, setSelectedAvatar] = useState(user.avatar);
  const [previewPhoto, setPreviewPhoto] = useState(user.customPhoto || null);
  const [profileStatus, setProfileStatus] = useState(null); // { type: 'success' | 'error', text: string }
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [showLoanModal, setShowLoanModal] = useState(false);
  const fileInputRef = useRef(null);

  // New room settings
  const [tableName, setTableName] = useState(`${user.name}'s Table`);
  const [isPrivate, setIsPrivate] = useState(false);
  const [bootAmount, setBootAmount] = useState(100);
  const [potLimit, setPotLimit] = useState(50000);
  const [botCount, setBotCount] = useState(0);
  const [quickBotCount, setQuickBotCount] = useState(3);

  useEffect(() => {
    setName(user.name);
    setSelectedAvatar(user.avatar);
    setPreviewPhoto(user.customPhoto || null);
  }, [user.name, user.avatar, user.customPhoto]);

  const handlePhotoSelect = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file, 160, 0.82);
      setPreviewPhoto(dataUrl);
      const trimmed = name.trim().length >= 2 ? name.trim() : user.name;
      updateProfile(trimmed, selectedAvatar, dataUrl);
      setProfileStatus({ type: 'success', text: 'Profile picture updated!' });
      setTimeout(() => setProfileStatus(null), 3000);
    } catch (err) {
      setProfileStatus({ type: 'error', text: err.message });
    }
  };

  const handleSaveProfile = (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setProfileStatus({ type: 'error', text: 'Nickname must be at least 2 characters.' });
      return;
    }
    updateProfile(trimmed, selectedAvatar, previewPhoto);
    setName(trimmed);
    setTableName(`${trimmed}'s Table`);
    setProfileStatus({ type: 'success', text: 'Profile updated!' });
    setTimeout(() => setProfileStatus(null), 3000);
  };

  const handleCreateSubmit = (e) => {
    e.preventDefault();
    onCreateRoom({
      name: tableName,
      isPrivate,
      config: {
        bootAmount: Number(bootAmount),
        potLimit: Number(potLimit)
      },
      botCount: Number(botCount)
    });
    setShowCreateModal(false);
  };

  const handleQuickPlayBot = () => {
    onCreateRoom({
      name: `${user.name} vs Bots`,
      isPrivate: true,
      config: {
        bootAmount: 100,
        potLimit: 50000
      },
      botCount: Number(quickBotCount),
      autoStart: true
    });
  };

  return (
    <div className="min-h-[100dvh] bg-gradient-to-b from-slate-950 via-felt-board to-slate-950 p-3 sm:p-8 flex flex-col items-center">
      {/* Top Banner Disclaimer + User Controls */}
      <div className="w-full max-w-4xl bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-2 mb-6 text-center text-xs text-amber-300 font-medium flex flex-wrap items-center justify-between gap-2">
        <span>🎮 FOR ENTERTAINMENT ONLY — Virtual chips only.</span>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowLoanModal(true)}
            className="flex items-center gap-1 bg-slate-900/90 hover:bg-slate-800 text-emerald-300 border border-emerald-500/40 font-bold px-2.5 py-1 rounded-lg text-xs transition active:scale-95 shadow"
            title="Request Coins from a Player"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" /> Loan / Request
          </button>
          {user.isAdmin && (
            <button
              onClick={() => setShowAdminModal(true)}
              className="flex items-center gap-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-2.5 py-1 rounded-lg text-xs transition active:scale-95 shadow"
            >
              <Shield className="w-3.5 h-3.5" /> Manage Coins
            </button>
          )}
          <button
            onClick={toggleSound}
            className="p-1.5 rounded-lg hover:bg-amber-500/20 text-amber-300"
            title={muted ? 'Unmute' : 'Mute'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            onClick={signOut}
            className="flex items-center gap-1 text-xs bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-white px-2.5 py-1 rounded-lg border border-slate-700 transition"
            title="Sign Out"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </div>

      {/* Notice Toast (e.g. Admin added coins) */}
      {noticeMessage && (
        <div className="w-full max-w-4xl mb-4 bg-emerald-900/80 border border-emerald-500/60 text-emerald-100 text-xs px-4 py-2.5 rounded-xl text-center shadow-lg flex items-center justify-center gap-2">
          <Coins className="w-4 h-4 text-amber-300" />
          <span>{noticeMessage}</span>
        </div>
      )}

      {/* Lobby Error Toast (e.g. invalid room code) */}
      {errorMessage && (
        <div className="w-full max-w-4xl mb-4 bg-rose-900/80 border border-rose-500/60 text-rose-100 text-xs px-4 py-2.5 rounded-xl text-center shadow-lg">
          {errorMessage}
        </div>
      )}

      {/* Main Container */}
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Left Column: Player Profile Card */}
        <div className="bg-slate-900/80 backdrop-blur-md border border-slate-800 rounded-3xl p-6 shadow-2xl flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold font-cinzel text-amber-400">Player Card</h2>
              <button
                onClick={claimDailyTopup}
                className="flex items-center gap-1 text-xs bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 px-2.5 py-1 rounded-full border border-amber-500/40 transition active:scale-95"
              >
                <Gift className="w-3.5 h-3.5" /> Free Top-Up
              </button>
            </div>

            {/* Profile Avatar & Custom Photo Upload */}
            <div className="flex flex-col items-center mb-5">
              <div className="relative mb-2">
                <div className="w-20 h-20 rounded-full bg-slate-800 border-2 border-amber-400 flex items-center justify-center text-4xl shadow-lg overflow-hidden">
                  {previewPhoto ? (
                    <img
                      src={previewPhoto}
                      alt={user.name}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    selectedAvatar
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 flex items-center justify-center border-2 border-slate-900 shadow-lg transition active:scale-95"
                  title="Upload Profile Picture"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoSelect}
                  className="hidden"
                />
              </div>

              {/* Photo Quick Actions */}
              <div className="flex flex-wrap items-center justify-center gap-1.5 mb-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-[11px] bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 px-2.5 py-1 rounded-full flex items-center gap-1 transition"
                >
                  <Camera className="w-3 h-3" /> {previewPhoto ? 'Change Pic' : 'Add Profile Pic'}
                </button>
                {user.photoURL && previewPhoto !== user.photoURL && (
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewPhoto(user.photoURL);
                      const trimmed = name.trim().length >= 2 ? name.trim() : user.name;
                      updateProfile(trimmed, selectedAvatar, user.photoURL);
                      setProfileStatus({ type: 'success', text: 'Google photo applied!' });
                      setTimeout(() => setProfileStatus(null), 3000);
                    }}
                    className="text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 px-2.5 py-1 rounded-full transition"
                  >
                    Use Google Pic
                  </button>
                )}
                {previewPhoto && (
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewPhoto(null);
                      const trimmed = name.trim().length >= 2 ? name.trim() : user.name;
                      updateProfile(trimmed, selectedAvatar, null);
                      setProfileStatus({ type: 'success', text: 'Switched back to avatar!' });
                      setTimeout(() => setProfileStatus(null), 3000);
                    }}
                    className="text-[11px] bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 border border-rose-800/50 px-2 py-1 rounded-full flex items-center gap-1 transition"
                    title="Remove Profile Picture"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>

              {user.isAdmin && (
                <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-full font-bold mb-1">
                  ADMIN ACCOUNT
                </span>
              )}
              <div className="flex items-center gap-1.5 mb-1 max-w-full">
                {user.photoURL && (
                  <img
                    src={user.photoURL}
                    alt={user.name}
                    className="w-4 h-4 rounded-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                )}
                <span className="text-[11px] text-slate-400 truncate">
                  {user.email}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xl font-bold text-amber-400">
                <span>🪙</span>
                <span>{user.chips.toLocaleString()}</span>
              </div>
              <span className="text-xs text-slate-400">Virtual Chips</span>
            </div>

            {/* Avatar Selector */}
            <div className="mb-4">
              <label className="text-xs text-slate-400 block mb-2">Or Choose Avatar:</label>
              <div className="grid grid-cols-5 gap-2">
                {AVATARS.map((av) => (
                  <button
                    key={av}
                    type="button"
                    onClick={() => {
                      setSelectedAvatar(av);
                      setPreviewPhoto(null);
                    }}
                    className={`text-xl p-1.5 rounded-xl border transition ${
                      !previewPhoto && selectedAvatar === av
                        ? 'bg-amber-500/20 border-amber-400 scale-110'
                        : 'bg-slate-800 border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    {av}
                  </button>
                ))}
              </div>
            </div>

            {/* Nickname input */}
            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div>
                <label className="text-xs text-slate-400 block mb-1">Nickname:</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={15}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>
              <button
                type="submit"
                className="w-full bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 py-2 rounded-xl border border-slate-700 transition active:scale-95"
              >
                Save Profile
              </button>

              {profileStatus && (
                <div
                  className={`flex items-center justify-center gap-1.5 text-xs font-medium px-3 py-2 rounded-xl border animate-fade-in ${
                    profileStatus.type === 'success'
                      ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-300'
                      : 'bg-rose-950/70 border-rose-500/50 text-rose-300'
                  }`}
                >
                  {profileStatus.type === 'success' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{profileStatus.text}</span>
                </div>
              )}
            </form>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-800 text-[11px] text-slate-500 text-center">
            Standard 52 Cards Deck • 3 Cards • Pure Realtime Action
          </div>
        </div>

        {/* Right Column: Public Lobby Tables & Join via Code */}
        <div className="md:col-span-2 space-y-6">
          {/* Quick Actions Bar */}
          <div className="bg-slate-900/80 backdrop-blur-md border border-slate-800 rounded-3xl p-5 shadow-2xl flex flex-col sm:flex-row gap-4 items-center justify-between">
            {/* Join by Code */}
            <div className="flex gap-2 w-full sm:w-auto">
              <input
                type="text"
                placeholder="6-Letter Room Code"
                value={roomCodeInput}
                onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                maxLength={6}
                className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white placeholder-slate-500 w-full sm:w-44 uppercase tracking-widest text-center font-bold focus:outline-none focus:border-amber-400"
              />
              <button
                onClick={() => roomCodeInput && onJoinRoom(roomCodeInput)}
                className="bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700 px-4 py-2 rounded-xl text-xs font-bold transition active:scale-95 whitespace-nowrap"
              >
                Join
              </button>
            </div>

            {/* Create Table Button */}
            <button
              onClick={() => setShowCreateModal(true)}
              className="w-full sm:w-auto bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 px-5 py-2.5 rounded-xl font-bold text-sm shadow-lg shadow-amber-950 flex items-center justify-center gap-2 transition active:scale-95"
            >
              <Plus className="w-4 h-4" /> Create Table
            </button>
          </div>

          {/* Solo Play vs Computer Bots Card */}
          <div className="bg-gradient-to-r from-slate-900/90 via-emerald-950/30 to-slate-900/90 backdrop-blur-md border border-emerald-500/30 rounded-3xl p-4 sm:p-5 shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-center sm:text-left">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
                <Bot className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-emerald-300">Play vs Computer Bots</h3>
                <p className="text-xs text-slate-400">
                  Practice mode with smart AI bots — your real coin balance is never deducted or added!
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-center">
              <select
                value={quickBotCount}
                onChange={(e) => setQuickBotCount(Number(e.target.value))}
                className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-400"
              >
                <option value={1}>1 Bot (1v1)</option>
                <option value={2}>2 Bots</option>
                <option value={3}>3 Bots (4-corner)</option>
                <option value={5}>5 Bots (Full Table)</option>
              </select>
              <button
                onClick={handleQuickPlayBot}
                className="bg-gradient-to-r from-emerald-500 to-green-500 hover:from-emerald-400 hover:to-green-400 text-slate-950 px-4 py-2 rounded-xl font-bold text-xs shadow-lg flex items-center gap-1.5 transition active:scale-95 whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" /> Play Now
              </button>
            </div>
          </div>

          {/* Public Tables List */}
          <div className="bg-slate-900/80 backdrop-blur-md border border-slate-800 rounded-3xl p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-bold text-white">Public Tables</h3>
              </div>
              <button
                onClick={() => socket?.emit('lobby:get_rooms')}
                className="text-xs text-slate-400 hover:text-white flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Refresh
              </button>
            </div>

            {publicRooms.length === 0 ? (
              <div className="text-center py-12 text-slate-500 border border-dashed border-slate-800 rounded-2xl">
                <p className="text-sm">No public tables open right now.</p>
                <p className="text-xs mt-1 text-slate-600">Create your own table and invite friends!</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {publicRooms.map((room) => (
                  <div
                    key={room.id}
                    className="bg-slate-800/60 border border-slate-700/60 hover:border-amber-400/50 rounded-2xl p-4 flex flex-col justify-between transition group"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-sm text-slate-200 group-hover:text-amber-400 transition truncate max-w-[150px]">
                          {room.name}
                        </span>
                        <span className="text-[10px] bg-slate-700 text-slate-300 px-2 py-0.5 rounded-full font-mono">
                          #{room.id}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-slate-400 mt-2">
                        <span>Players: {room.playerCount}/{room.maxPlayers}</span>
                        <span>Boot: 🪙{room.bootAmount}</span>
                      </div>
                    </div>

                    <button
                      onClick={() => onJoinRoom(room.id)}
                      className="mt-4 w-full bg-slate-700 hover:bg-amber-500 hover:text-slate-950 text-amber-300 font-semibold py-2 rounded-xl text-xs transition flex items-center justify-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5" /> Join Table
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Create Table Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl">
            <h3 className="text-lg font-bold text-amber-400 mb-4 font-cinzel">Create New Table</h3>

            <form onSubmit={handleCreateSubmit} className="space-y-4 text-xs">
              <div>
                <label className="text-slate-400 block mb-1">Table Name:</label>
                <input
                  type="text"
                  value={tableName}
                  onChange={(e) => setTableName(e.target.value)}
                  maxLength={25}
                  required
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 block mb-1">Boot Amount (🪙):</label>
                  <select
                    value={bootAmount}
                    onChange={(e) => setBootAmount(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-400"
                  >
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                    <option value={500}>500</option>
                    <option value={1000}>1000</option>
                  </select>
                </div>

                <div>
                  <label className="text-slate-400 block mb-1">Pot Limit (🪙):</label>
                  <select
                    value={potLimit}
                    onChange={(e) => setPotLimit(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-400"
                  >
                    <option value={20000}>20,000</option>
                    <option value={50000}>50,000</option>
                    <option value={100000}>100,000</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Computer Bots (Optional):</label>
                <select
                  value={botCount}
                  onChange={(e) => setBotCount(Number(e.target.value))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-400"
                >
                  <option value={0}>0 Bots (Humans Only)</option>
                  <option value={1}>1 Bot</option>
                  <option value={2}>2 Bots</option>
                  <option value={3}>3 Bots</option>
                  <option value={5}>5 Bots</option>
                </select>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <input
                  type="checkbox"
                  id="privateCheckbox"
                  checked={isPrivate}
                  onChange={(e) => setIsPrivate(e.target.checked)}
                  className="rounded accent-amber-500 w-4 h-4 cursor-pointer"
                />
                <label htmlFor="privateCheckbox" className="text-slate-300 text-xs cursor-pointer flex items-center gap-1.5">
                  {isPrivate ? <Lock className="w-3.5 h-3.5 text-amber-400" /> : <Unlock className="w-3.5 h-3.5 text-slate-500" />}
                  Private Room (Only joinable via 6-letter code or link)
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl text-slate-400 hover:text-white bg-slate-800 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-lg transition active:scale-95"
                >
                  Create & Sit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Coin Manager Modal */}
      {user.isAdmin && (
        <AdminCoinsModal
          isOpen={showAdminModal}
          onClose={() => setShowAdminModal(false)}
        />
      )}

      {/* Peer-to-Peer Coin Loan Request Modal */}
      <CoinShareModal
        isOpen={showLoanModal}
        onClose={() => setShowLoanModal(false)}
      />
    </div>
  );
};
