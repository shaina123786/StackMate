import React, { useEffect, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useDispatch } from "react-redux";
import axios from "axios";
import { BASE_URL } from "../utils/constant";
import { removeFeed } from "../utils/feedSlice";
import { removeRequest } from "../utils/requestSlice";
import UserCard from "./UserCard";

const UserProfileView = () => {
  const { userId } = useParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const [profileUser, setProfileUser] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState("none");
  const [requestId, setRequestId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  useEffect(() => {
    const fetchUserProfile = async () => {
      try {
        setLoading(true);
        setError("");
        const res = await axios.get(`${BASE_URL}/user/profile/${userId}`, {
          withCredentials: true,
        });
        setProfileUser(res?.data?.data);
        setConnectionStatus(res?.data?.connectionStatus || "none");
        setRequestId(res?.data?.requestId || null);
      } catch (err) {
        setError(err?.response?.data?.message || "Could not load user profile.");
      } finally {
        setLoading(false);
      }
    };

    if (userId) fetchUserProfile();
  }, [userId]);

  const handleSendInterest = async () => {
    const previousStatus = connectionStatus;
    setConnectionStatus("sent");
    dispatch(removeFeed(userId));

    try {
      await axios.post(
        `${BASE_URL}/request/send/interested/${userId}`,
        {},
        { withCredentials: true }
      );
    } catch (err) {
      console.log("Send Request Error:", err);
      setConnectionStatus(previousStatus);
    }
  };

  const handleReviewRequest = async (status) => {
    if (!requestId) return;
    const previousStatus = connectionStatus;
    setConnectionStatus(status === "accepted" ? "connected" : "rejected");

    try {
      setActionLoading(true);
      await axios.post(
        `${BASE_URL}/request/review/${status}/${requestId}`,
        {},
        { withCredentials: true }
      );
      dispatch(removeRequest(requestId));
    } catch (err) {
      console.log("Review Request Error:", err);
      setConnectionStatus(previousStatus);
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return <p className="text-center text-[#C9A84C] mt-12">Loading profile...</p>;
  }

  if (error || !profileUser) {
    return (
      <div className="flex flex-col items-center mt-12 gap-4">
        <p className="text-red-400 font-semibold">{error || "User not found"}</p>
        <button
          onClick={() => navigate(-1)}
          className="px-5 py-2 rounded-xl bg-[#111827] border border-[#C9A84C]/40 text-[#C9A84C] text-sm font-semibold hover:bg-[#C9A84C]/15 transition cursor-pointer"
        >
          ← Back
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center my-8 px-4 gap-5">
      <UserCard user={profileUser} isEdit={true}>
        {connectionStatus === "none" && (
          <button
            onClick={handleSendInterest}
            className="w-full py-2.5 rounded-xl bg-green-100 text-green-600 font-semibold hover:bg-green-200 transition cursor-pointer active:scale-95"
          >
            Interested
          </button>
        )}

        {connectionStatus === "received" && (
          <>
            <button
              disabled={actionLoading}
              onClick={() => handleReviewRequest("rejected")}
              className="w-1/2 py-2 rounded-xl bg-red-100 text-red-600 font-semibold hover:bg-red-200 transition cursor-pointer active:scale-95 disabled:opacity-50"
            >
              Reject
            </button>
            <button
              disabled={actionLoading}
              onClick={() => handleReviewRequest("accepted")}
              className="w-1/2 py-2 rounded-xl bg-green-100 text-green-600 font-semibold hover:bg-green-200 transition cursor-pointer active:scale-95 disabled:opacity-50"
            >
              Accept
            </button>
          </>
        )}

        {connectionStatus === "sent" && (
          <div className="w-full py-2.5 rounded-xl bg-[#0A0F1E] border border-[#C9A84C]/40 text-[#C9A84C] text-center text-sm font-semibold">
             Request Sent
          </div>
        )}

        {connectionStatus === "connected" && (
          <Link to={`/chat/${userId}`} className="w-full">
            <button className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#C9A84C] to-[#D4A017] text-[#0A0F1E] font-bold text-xs uppercase tracking-wider hover:scale-105 transition cursor-pointer">
              💬 Chat
            </button>
          </Link>
        )}

        {(connectionStatus === "ignored" || connectionStatus === "rejected") && (
          <div className="w-full py-2 rounded-xl bg-[#0A0F1E] border border-gray-700 text-gray-400 text-center text-sm capitalize">
            Request {connectionStatus}
          </div>
        )}
      </UserCard>

      <button
        onClick={() => navigate(-1)}
        className="px-6 py-2 rounded-xl bg-[#111827] border border-[#C9A84C]/40 text-[#C9A84C] text-sm font-semibold hover:bg-[#C9A84C]/15 transition cursor-pointer"
      >
        ← Back
      </button>
    </div>
  );
};

export default UserProfileView;