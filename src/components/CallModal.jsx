import React, { useEffect, useState, useRef } from "react";

const ICE_SERVERS = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};

const CallModal = ({
  socket,
  loggedInUser,
  targetUserId,
  targetUser,
  outgoingCallType,
  onClearOutgoing,
}) => {
  const [callState, setCallState] = useState("idle");
  const [callType, setCallType] = useState("audio");
  const [incomingCallData, setIncomingCallData] = useState(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);

  const peerConnectionRef = useRef(null);
  const localStreamRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const callTimerRef = useRef(null);
  const ringtoneIntervalRef = useRef(null);
  const audioCtxRef = useRef(null);

  const formatDuration = (secs) =>
    `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;

  const stopRingtone = () => {
    if (ringtoneIntervalRef.current) {
      clearInterval(ringtoneIntervalRef.current);
      ringtoneIntervalRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

   const playRingtone = (mode = "ringing") => {
    stopRingtone();
    const playTone = () => {
      try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        const ctx = new AudioContext();
        if (ctx.state === "suspended") ctx.resume();
        audioCtxRef.current = ctx;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";

        if (mode === "calling") {
          osc.frequency.setValueAtTime(380, ctx.currentTime);
        } else if (mode === "incoming") {
          osc.frequency.setValueAtTime(520, ctx.currentTime);
          osc.frequency.setValueAtTime(660, ctx.currentTime + 0.25);
        } else {
          osc.frequency.setValueAtTime(440, ctx.currentTime);
          osc.frequency.setValueAtTime(480, ctx.currentTime + 0.2);
        }

        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.85);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.85);
      } catch (e) {}
    };

    playTone();
    ringtoneIntervalRef.current = setInterval(playTone, 2000);
  };

  const getSafeMediaStream = async (type) => {
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: type === "video",
      });
    } catch (err) {
      try {
        return await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (audioErr) {
        return null;
      }
    }
  };

  const cleanupCall = () => {
    stopRingtone();
    if (callTimerRef.current) {
      clearInterval(callTimerRef.current);
      callTimerRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }
    pendingCandidatesRef.current = [];
    setCallState("idle");
    setIncomingCallData(null);
    setIsMuted(false);
    setIsVideoOff(false);
    setCallSeconds(0);
    if (onClearOutgoing) onClearOutgoing();
  };

  const startCallTimer = () => {
    stopRingtone();
    if (callTimerRef.current) clearInterval(callTimerRef.current);
    setCallSeconds(0);
    callTimerRef.current = setInterval(() => {
      setCallSeconds((prev) => prev + 1);
    }, 1000);
  };

  const createPeerConnection = (remoteUserId) => {
    const pc = new RTCPeerConnection(ICE_SERVERS);

    pc.onicecandidate = (event) => {
      if (event.candidate && socket) {
        socket.emit("iceCandidate", {
          to: remoteUserId,
          candidate: event.candidate,
        });
      }
    };

    pc.ontrack = (event) => {
      const [remoteStream] = event.streams;
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream;
      if (remoteAudioRef.current) remoteAudioRef.current.srcObject = remoteStream;
    };

    peerConnectionRef.current = pc;
    return pc;
  };

  useEffect(() => {
    if (!outgoingCallType || !socket || !loggedInUser) return;

    const startCall = async () => {
      try {
        const stream = await getSafeMediaStream(outgoingCallType);
        localStreamRef.current = stream;
        setCallType(outgoingCallType);
        setCallState("calling");

        setTimeout(() => {
          if (localVideoRef.current && outgoingCallType === "video" && stream) {
            localVideoRef.current.srcObject = stream;
          }
        }, 100);

        const pc = createPeerConnection(targetUserId);
        if (stream) {
          stream.getTracks().forEach((track) => pc.addTrack(track, stream));
        } else {
          pc.addTransceiver("audio", { direction: "recvonly" });
          if (outgoingCallType === "video") {
            pc.addTransceiver("video", { direction: "recvonly" });
          }
        }

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        socket.emit("callUser", {
          userToCall: targetUserId,
          signalData: offer,
          from: loggedInUser._id,
          name: `${loggedInUser.firstName} ${loggedInUser.lastName || ""}`.trim(),
          callType: outgoingCallType,
        });
      } catch (err) {
        console.error("Outgoing call error:", err);
        cleanupCall();
      }
    };

    startCall();
  }, [outgoingCallType, socket]);

  useEffect(() => {
    if (!socket) return;

    const handleRinging = () => {
      setCallState("ringing");
      playRingtone(false);
    };

    const handleIncoming = (data) => {
      setIncomingCallData(data);
      setCallType(data.callType || "audio");
      setCallState("incoming");
      playRingtone(true);
    };

    const handleAccepted = async (signal) => {
      setCallState("connected");
      startCallTimer();
      if (peerConnectionRef.current) {
        await peerConnectionRef.current.setRemoteDescription(new RTCSessionDescription(signal));
        for (const candidate of pendingCandidatesRef.current) {
          await peerConnectionRef.current.addIceCandidate(new RTCIceCandidate(candidate));
        }
        pendingCandidatesRef.current = [];
      }
    };

    const handleIce = async ({ candidate }) => {
      if (peerConnectionRef.current && peerConnectionRef.current.remoteDescription) {
        try {
          await peerConnectionRef.current.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (err) {}
      } else {
        pendingCandidatesRef.current.push(candidate);
      }
    };

    const handleEnded = () => cleanupCall();

    socket.on("callRinging", handleRinging);
    socket.on("incomingCall", handleIncoming);
    socket.on("callAccepted", handleAccepted);
    socket.on("iceCandidate", handleIce);
    socket.on("callEnded", handleEnded);

    return () => {
      socket.off("callRinging", handleRinging);
      socket.off("incomingCall", handleIncoming);
      socket.off("callAccepted", handleAccepted);
      socket.off("iceCandidate", handleIce);
      socket.off("callEnded", handleEnded);
      cleanupCall();
    };
  }, [socket]);

  const acceptIncomingCall = async () => {
    if (!incomingCallData || !socket) return;
    try {
      stopRingtone();
      const type = incomingCallData.callType || "audio";
      const stream = await getSafeMediaStream(type);

      localStreamRef.current = stream;
      setCallType(type);
      setCallState("connected");
      startCallTimer();

      setTimeout(() => {
        if (localVideoRef.current && type === "video" && stream) {
          localVideoRef.current.srcObject = stream;
        }
      }, 100);

      const pc = createPeerConnection(incomingCallData.from);
      if (stream) {
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      }

      await pc.setRemoteDescription(new RTCSessionDescription(incomingCallData.signal));

      for (const candidate of pendingCandidatesRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      }
      pendingCandidatesRef.current = [];

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      socket.emit("answerCall", {
        to: incomingCallData.from,
        signal: answer,
      });
    } catch (err) {
      console.error("Accept call error:", err);
      endActiveCall();
    }
  };

  const endActiveCall = () => {
    const remoteId = incomingCallData?.from || targetUserId;
    if (socket && remoteId) {
      if (callState === "calling" || callState === "ringing") {
        socket.emit("missedCall", {
          from: loggedInUser?._id,
          to: remoteId,
          callType,
        });
      }
      socket.emit("endCall", { to: remoteId });
    }
    cleanupCall();
  };

  const toggleMute = () => {
    if (!localStreamRef.current) return;
    localStreamRef.current.getAudioTracks().forEach((track) => {
      track.enabled = !track.enabled;
    });
    setIsMuted((prev) => !prev);
  };

  const toggleVideoTrack = () => {
    if (!localStreamRef.current) return;
    localStreamRef.current.getVideoTracks().forEach((track) => {
      track.enabled = !track.enabled;
    });
    setIsVideoOff((prev) => !prev);
  };

  return (
    <>
      <audio ref={remoteAudioRef} autoPlay className="hidden" />

      {callState !== "idle" && (
        <div className="absolute inset-0 bg-[#070B14]/95 z-50 flex flex-col items-center justify-between p-6">
          <div className="text-center mt-4">
            <p className="text-xs uppercase tracking-widest text-[#C9A84C]/80 mb-1">
              {callType === "video" ? "Video Call" : "Voice Call"}
            </p>
            <h3 className="text-xl font-bold text-[#C9A84C]">
              {callState === "incoming"
                ? incomingCallData?.name || "Incoming Call"
                : targetUser
                ? `${targetUser.firstName} ${targetUser.lastName || ""}`
                : "Developer"}
            </h3>
            <p className="text-sm text-gray-300 mt-1">
              {callState === "calling"
                ? "Calling..."
                : callState === "ringing"
                ? "Ringing..."
                : callState === "incoming"
                ? `Incoming ${callType} call...`
                : formatDuration(callSeconds)}
            </p>
          </div>

          {callType === "video" ? (
            <div className="relative w-full max-w-xl h-80 bg-[#111827] rounded-2xl overflow-hidden border border-[#C9A84C]/30 flex items-center justify-center">
              <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover" />
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="w-32 h-24 object-cover rounded-xl border-2 border-[#C9A84C] absolute bottom-3 right-3 bg-black"
              />
            </div>
          ) : (
            <div className="w-28 h-28 rounded-full bg-gradient-to-br from-yellow-500 to-yellow-700 flex items-center justify-center text-black text-4xl font-bold border-4 border-[#C9A84C] shadow-[0_0_35px_rgba(201,168,76,0.4)]">
              {(callState === "incoming"
                ? incomingCallData?.name?.charAt(0)
                : targetUser?.firstName?.charAt(0)
              )?.toUpperCase() || "?"}
            </div>
          )}

          <div className="flex items-center gap-5 mb-4">
            {callState === "incoming" ? (
              <>
                <button
                  type="button"
                  onClick={endActiveCall}
                  className="px-6 py-3 rounded-full bg-red-600 text-white font-bold text-sm hover:bg-red-700 transition cursor-pointer"
                >
                  Decline
                </button>
                <button
                  type="button"
                  onClick={acceptIncomingCall}
                  className="px-6 py-3 rounded-full bg-emerald-500 text-black font-bold text-sm hover:bg-emerald-400 transition cursor-pointer"
                >
                  Accept
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={toggleMute}
                  className={`w-12 h-12 rounded-full flex items-center justify-center text-lg border transition cursor-pointer ${
                    isMuted
                      ? "bg-red-500/20 border-red-500 text-red-400"
                      : "bg-[#111827] border-[#C9A84C]/40 text-[#C9A84C]"
                  }`}
                >
                  {isMuted ? "🔇" : "🎙️"}
                </button>

                {callType === "video" && (
                  <button
                    type="button"
                    onClick={toggleVideoTrack}
                    className={`w-12 h-12 rounded-full flex items-center justify-center text-lg border transition cursor-pointer ${
                      isVideoOff
                        ? "bg-red-500/20 border-red-500 text-red-400"
                        : "bg-[#111827] border-[#C9A84C]/40 text-[#C9A84C]"
                    }`}
                  >
                    {isVideoOff ? "🚫" : "📹"}
                  </button>
                )}

                <button
                  type="button"
                  onClick={endActiveCall}
                  className="px-6 py-3 rounded-full bg-red-600 text-white font-bold text-sm hover:bg-red-700 transition cursor-pointer"
                >
                  End Call
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};

export default CallModal;