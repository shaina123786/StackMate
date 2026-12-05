import React, { useState, useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import { BASE_URL } from "../utils/constant";
import { removeUser } from "../utils/userSlice";
import axios from "axios";
import { createSocketConnection } from "../utils/socket";

const Navbar = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const user = useSelector((store) => store.user);
  const [requests, setRequests] = useState([]);
  const [connections, setConnections] = useState([]);
  const [msgNotifs, setMsgNotifs] = useState([]);
  const [showNotif, setShowNotif] = useState(false);
  const notifRef = useRef();

  // Search States
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const searchRef = useRef();

  const handleLogout = async () => {
    try {
      await axios.post(BASE_URL + "/logout", {}, { withCredentials: true });
      dispatch(removeUser());
      navigate("/login");
    } catch (err) {
      console.log(err);
    }
  };

  useEffect(() => {
    if (!user || searchQuery.trim().length < 2) {
      setSearchResults([]);
      return;
    }

    const delayDebounce = setTimeout(async () => {
      try {
        setIsSearching(true);
        const res = await axios.get(
          `${BASE_URL}/user/search?q=${encodeURIComponent(searchQuery.trim())}`,
          { withCredentials: true }
        );
        setSearchResults(res?.data?.data || []);
        setShowSearchDropdown(true);
      } catch (err) {
        console.log("Search Error:", err);
      } finally {
        setIsSearching(false);
      }
    }, 300);

    return () => clearTimeout(delayDebounce);
  }, [searchQuery, user]);

  useEffect(() => {
    const fetchNotif = async () => {
      try {
        const reqRes = await axios.get(BASE_URL + "/user/request/received", {
          withCredentials: true,
        });

        const conRes = await axios.get(BASE_URL + "/user/connections", {
          withCredentials: true,
        });

        const msgRes = await axios.get(BASE_URL + "/user/message-notifications", {
          withCredentials: true,
        });

        setRequests(reqRes.data.data || []);
        setConnections((conRes.data.data || []).reverse().slice(0, 3));

        setMsgNotifs(
          (msgRes.data.data || []).map((n) => ({
            type: "message",
            data: n.sender,
            id: `msg-${n.sender?._id}`,
          }))
        );
      } catch (err) {
        console.log(err);
      }
    };

    if (user) {
      fetchNotif();
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;

    const socket = createSocketConnection();

    socket.on("connect", () => {
      socket.emit("registerUser", user._id);
    });

    socket.on("newMessageNotification", (data) => {
      setMsgNotifs((prev) => {
        const withoutThisSender = prev.filter((n) => n.id !== `msg-${data.senderId}`);
        return [
          {
            type: "message",
            data: { _id: data.senderId, firstName: data.senderName, photoUrl: null },
            id: `msg-${data.senderId}`,
          },
          ...withoutThisSender,
        ];
      });
    });

    return () => {
      socket.disconnect();
    };
  }, [user]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setShowNotif(false);
      }
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setShowSearchDropdown(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const allNotif = [
    ...msgNotifs,
    ...requests.map((r) => ({
      type: "request",
      data: r.sender,
      id: r._id,
    })),
    ...connections.map((c) => ({
      type: "accepted",
      data: c,
      id: c._id,
    })),
  ];

  return (
    <div
      className="flex justify-between items-center px-8 py-4 sticky top-0 z-50 gap-4"
      style={{
        background: "#070B14",
        borderBottom: "1px solid #C9A84C44",
        boxShadow: "0 2px 20px rgba(201, 168, 76, 0.1)",
      }}
    >
      {/* LOGO */}
      <Link
        to="/feed"
        className="flex items-center gap-2 hover:scale-105 transition shrink-0"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="26"
          height="26"
          fill="none"
          stroke="#C9A84C"
          strokeWidth="2"
          className="drop-shadow-[0_0_6px_rgba(201,168,76,0.6)]"
        >
          <path d="M13 2L3 14h7v8l10-12h-7z" />
        </svg>

        <span className="text-xl font-bold tracking-widest text-[#C9A84C]">
          StackMate
        </span>
      </Link>

      {/* SEARCH BAR (Center) */}
      {user && (
        <div ref={searchRef} className="relative flex-1 max-w-md mx-4">
          <div className="flex items-center bg-[#111827] border border-[#C9A84C]/30 rounded-full px-4 py-2 focus-within:border-[#C9A84C] transition">
            <span className="text-[#C9A84C] text-sm mr-2">🔍</span>
            <input
              type="text"
              value={searchQuery}
              onFocus={() => searchQuery.trim().length >= 2 && setShowSearchDropdown(true)}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search developers by name or skill..."
              className="bg-transparent text-sm text-[#E8D5A3] placeholder-gray-500 w-full focus:outline-none"
            />
            {searchQuery && (
              <button
                onClick={() => {
                  setSearchQuery("");
                  setSearchResults([]);
                  setShowSearchDropdown(false);
                }}
                className="text-gray-400 hover:text-white text-xs ml-2"
              >
                ✖
              </button>
            )}
          </div>

          {/* SEARCH RESULTS DROPDOWN */}
          {showSearchDropdown && searchQuery.trim().length >= 2 && (
            <div className="absolute left-0 right-0 mt-2 bg-[#111827] border border-[#C9A84C]/40 rounded-2xl shadow-2xl overflow-hidden z-50">
              {isSearching ? (
                <p className="text-xs text-gray-400 p-4 text-center">Searching...</p>
              ) : searchResults.length === 0 ? (
                <p className="text-xs text-gray-400 p-4 text-center">
                  No developers found for "{searchQuery}"
                </p>
              ) : (
                <div className="max-h-72 overflow-y-auto divide-y divide-gray-800">
                  {searchResults.map((dev) => (
                    <div
                      key={dev._id}
                      onClick={() => {
                        setShowSearchDropdown(false);
                        setSearchQuery("");
                        navigate(`/user/${dev._id}`);
                      }}
                      className="flex items-center justify-between px-4 py-3 hover:bg-[#C9A84C]/10 cursor-pointer transition"
                    >
                      <div className="flex items-center gap-3">
                        {dev.photoUrl ? (
                          <img
                            src={dev.photoUrl}
                            alt="avatar"
                            className="w-9 h-9 rounded-full object-cover border border-[#C9A84C]"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-yellow-500 to-yellow-700 flex items-center justify-center text-black text-sm font-bold">
                            {dev.firstName?.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <p className="text-sm font-semibold text-[#C9A84C]">
                            {dev.firstName} {dev.lastName || ""}
                          </p>
                          <p className="text-[11px] text-gray-400 truncate max-w-[200px]">
                            {dev.skills?.length > 0
                              ? dev.skills.slice(0, 3).join(", ")
                              : dev.about || "Developer"}
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] text-[#C9A84C] font-semibold">
                        View →
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* USER SECTION */}
      {user && (
        <div className="flex items-center gap-5 shrink-0">
          {/* NOTIFICATION BELL */}
          <div ref={notifRef} className="relative mt-1">
            <div
              onClick={() => setShowNotif(!showNotif)}
              className="cursor-pointer text-2xl text-[#C9A84C] hover:scale-110 transition duration-200"
            >
              🔔
            </div>

            {allNotif.length > 0 && (
              <span className="absolute -top-1.5 -right-1.5 bg-red-500 text-[10px] text-white px-1.5 py-0.5 rounded-full font-bold shadow-lg">
                {allNotif.length}
              </span>
            )}

            {showNotif && (
              <div className="absolute right-0 mt-4 w-72 p-4 rounded-2xl bg-[#111827] border border-[#C9A84C33] shadow-[0_10px_40px_rgba(0,0,0,0.7)] animate-fadeIn z-50">
                <p className="text-[#C9A84C] font-bold mb-3 tracking-wide">
                  Notifications
                </p>

                {allNotif.length === 0 ? (
                  <p className="text-gray-400 text-sm italic">
                    No notifications yet
                  </p>
                ) : (
                  <div className="flex flex-col gap-2.5 max-h-60 overflow-y-auto pr-1">
                   {allNotif.slice(0, 4).map((item) => (
                      <div
                        key={item.id}
                        onClick={() => {
                          const targetId = item.data?._id;
                          if (targetId) {
                            setShowNotif(false);
                            navigate(`/user/${targetId}`);
                          }
                        }}
                        className="flex items-center gap-3 text-sm text-gray-300 pb-2 border-b border-gray-800 last:border-0 hover:bg-[#C9A84C]/10 p-1.5 rounded-lg cursor-pointer transition"
                      >
                        {item.data?.photoUrl ? (
                          <img
                            src={item.data.photoUrl}
                            alt="avatar"
                            className="w-7 h-7 rounded-full object-cover border border-[#C9A84C44]"
                          />
                        ) : (
                          <div className="w-7 h-7 rounded-full bg-gradient-to-br from-yellow-500 to-yellow-700 flex items-center justify-center text-black text-xs font-bold border border-[#C9A84C44]">
                            {item.data?.firstName?.charAt(0).toUpperCase()}
                          </div>
                        )}

                        <p className="flex-1">
                          <span className="text-[#C9A84C] font-semibold">
                            {item.data?.firstName}
                          </span>{" "}
                          <span className="text-gray-300">
                            {item.type === "request"
                              ? "sent you a request"
                              : item.type === "message"
                              ? "sent you a message"
                              : "is now connected with you"}
                          </span>
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <Link
                  to="/notifications"
                  onClick={() => setShowNotif(false)}
                  className="block text-center mt-3 text-[#C9A84C] text-sm font-semibold hover:underline"
                >
                  View all
                </Link>
              </div>
            )}
          </div>

          <span className="text-sm text-[#E8D5A3]">
            Welcome,{" "}
            <span className="text-[#C9A84C] font-semibold">
              {user.firstName}
            </span>
          </span>

          <div className="dropdown dropdown-end mt-1">
            <div
              tabIndex={0}
              role="button"
              className="w-10 h-10 rounded-full flex items-center justify-center overflow-hidden cursor-pointer border-2 border-[#C9A84C] hover:scale-105 transition"
            >
              {user.photoUrl ? (
                <img
                  src={user.photoUrl}
                  alt="avatar"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full rounded-full bg-gradient-to-br from-yellow-500 to-yellow-700 flex items-center justify-center text-black text-lg font-bold">
                  {user.firstName?.charAt(0).toUpperCase()}
                </div>
              )}
            </div>

            <ul
              tabIndex={0}
              className="menu dropdown-content mt-4 w-56 p-2 rounded-xl shadow-xl z-50"
              style={{
                background: "#111827",
                border: "1px solid #C9A84C33",
              }}
            >
              <li>
                <Link
                  to="/profile/edit"
                  className="text-[#E8D5A3] hover:bg-[#C9A84C]/10 rounded-lg py-2.5"
                >
                  👤 Profile
                </Link>
              </li>

              <li>
                <Link
                  to="/feed"
                  className="text-[#E8D5A3] hover:bg-[#C9A84C]/10 rounded-lg py-2.5"
                >
                  📰 Feed
                </Link>
              </li>

              <li>
                <Link
                  to="/connections"
                  className="text-[#E8D5A3] hover:bg-[#C9A84C]/10 rounded-lg py-2.5"
                >
                  🤝 Connections
                </Link>
              </li>

              <li>
                <Link
                  to="/request"
                  className="text-[#E8D5A3] hover:bg-[#C9A84C]/10 rounded-lg py-2.5"
                >
                  📩 Requests
                </Link>
              </li>

              <div className="h-px bg-gray-800 my-1.5"></div>

              <li>
                <button
                  onClick={handleLogout}
                  className="text-red-400 hover:bg-red-500/10 rounded-lg py-2.5"
                >
                  🚪 Logout
                </button>
              </li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};

export default Navbar;