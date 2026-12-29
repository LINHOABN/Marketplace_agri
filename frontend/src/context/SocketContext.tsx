import React, { useEffect, useState } from "react";
import { io, Socket } from "socket.io-client";
import { toast } from "react-hot-toast";
import { useUser } from "../hooks/useUser";
import { SocketContext } from "./useSocket";
import { SOCKET_URL } from "../config";
import { playNotificationSound, showSystemNotification } from "../utils/notificationSound";

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { currentUser } = useUser();
    const [socket, setSocket] = useState<Socket | null>(null);
    const [onlineUsers, setOnlineUsers] = useState<string[]>([]);
    const [incomingCall, setIncomingCall] = useState<any | null>(null);
    const [isConnected, setIsConnected] = useState(false);

    useEffect(() => {
        if (!currentUser) {
            setIncomingCall(null);
            if (socket) {
                socket.disconnect();
                setSocket(null);
            }
            return;
        }

        // Persistant token (reste connecté jusqu'au clic sur Déconnexion)
        const token = localStorage.getItem("access_token") || sessionStorage.getItem("access_token");

        if (!token) return;

        // Demander la permission pour les notifications système (bannière téléphone / ordinateur)
        if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "default") {
            Notification.requestPermission().catch(() => {});
        }

        // Connexion stable (Websocket + polling en secours pour réseaux mobiles)
        const newSocket = io(SOCKET_URL, {
            auth: { token },
            transports: ["websocket", "polling"],
            reconnection: true,
            reconnectionAttempts: 20,
            reconnectionDelay: 3000,
        });

        newSocket.on("connect", () => {
            const userIdStr = String(currentUser.id);
            console.log("[Socket] Connected:", newSocket.id, "Joining as:", userIdStr);
            newSocket.emit("join", userIdStr);
            setIsConnected(true);
        });

        newSocket.on("reconnect", () => {
            const userIdStr = String(currentUser.id);
            console.log("[Socket] Reconnected. Re-joining as:", userIdStr);
            newSocket.emit("join", userIdStr);
        });

        // Ensure join is emitted even if connect happened before this effect fully registered
        if (newSocket.connected) {
            newSocket.emit("join", String(currentUser.id));
            setIsConnected(true);
        }

        newSocket.on("disconnect", (reason) => {
            console.log("[Socket] Disconnected:", reason);
            setIsConnected(false);
        });

        newSocket.on("new-message", (data: any) => {
            const currentPath = window.location.pathname;
            const isViewingChat =
                currentPath.includes("/conversations") ||
                currentPath.includes("/chat/");
            const sender = data.sender_name || "un interlocuteur";
            playNotificationSound("message");
            if (!isViewingChat) {
                toast(`Nouveau message de ${sender}`, {
                    style: {
                        borderRadius: "10px",
                        background: "#171717",
                        color: "#F5F0E8",
                        border: "1px solid #A68A64",
                    },
                    duration: 4500,
                });
                showSystemNotification(
                    `Message de ${sender}`,
                    data.content || "Vous avez reçu un nouveau message sur LinhoStyle.",
                    "/conversations"
                );
            } else if (document.hidden) {
                showSystemNotification(
                    `Message de ${sender}`,
                    data.content || "Vous avez reçu un nouveau message sur LinhoStyle.",
                    "/conversations"
                );
            }
        });

        newSocket.on("new-notification", (data: any) => {
            const title = data.title || "Nouvelle notification";
            const body = data.message || data.body || "Consultez votre espace LinhoStyle.";
            playNotificationSound("notification");
            toast(title, {
                style: {
                    borderRadius: "10px",
                    background: "#171717",
                    color: "#F5F0E8",
                    border: "1px solid #A68A64",
                },
                duration: 5000,
            });
            showSystemNotification(title, body, data.link || "/notifications");
        });

        newSocket.on("incoming-call", (data: any) => {
            console.log("[Socket] Incoming call received:", data);
            setIncomingCall(data);
            const caller = data.callerName || "un utilisateur";
            playNotificationSound("call");
            showSystemNotification(
                `Appel entrant de ${caller}`,
                "Appuyez pour répondre sur LinhoStyle.",
                "/conversations"
            );

            // Notification immédiat même si le toast global de MainLayout échoue
            toast.success(`Appel entrant de ${caller}`, {
                duration: 10000,
                position: "top-right",
            });

            try {
                if (navigator.vibrate) {
                    navigator.vibrate([500, 200, 500, 200, 500]);
                }
            } catch (vibrateErr) {
                console.warn("Vibration blocked by browser policy:", vibrateErr);
            }
        });

        const heartbeat = setInterval(() => {
            if (newSocket.connected) {
                newSocket.emit("ping_alive");
            }
        }, 30000);

        newSocket.on("call-ended", () => {
            console.log("[Socket] Call ended event received");
            setIncomingCall(null);
        });

        newSocket.on("user-connected", (userIds: string[]) => {
            setOnlineUsers(userIds);
        });

        setSocket(newSocket);

        return () => {
            clearInterval(heartbeat);
            newSocket.disconnect();
            setSocket(null);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentUser?.id, currentUser?.role]);

    return (
        <SocketContext.Provider value={{ socket, onlineUsers, incomingCall, setIncomingCall, isConnected }}>
            {children}
        </SocketContext.Provider>
    );
};
