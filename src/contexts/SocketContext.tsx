import React, { createContext, useContext, useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { apiFetch } from '../services/api';
import { OledDisplayPayload, PublicQueueSnapshot } from '../types/civicqueue';

interface SocketContextValue {
  socket: Socket | null;
  connected: boolean;
  queueSnapshot: PublicQueueSnapshot | null;
  latestOled: OledDisplayPayload | null;
  refreshQueueSnapshot: () => Promise<void>;
}

const SocketContext = createContext<SocketContextValue | null>(null);

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [queueSnapshot, setQueueSnapshot] = useState<PublicQueueSnapshot | null>(null);
  const [latestOled, setLatestOled] = useState<OledDisplayPayload | null>(null);

  const refreshQueueSnapshot = async () => {
    try {
      const snap = await apiFetch<PublicQueueSnapshot>('/api/queue/status');
      setQueueSnapshot(snap);
      setLatestOled(snap.oledPayload);
    } catch {
      // ignore transient network fetch error
    }
  };

  useEffect(() => {
    void refreshQueueSnapshot();

    const s = io({
      withCredentials: true,
      transports: ['polling', 'websocket'],
    });
    setSocket(s);

    s.on('connect', () => {
      setConnected(true);
      s.emit('join:queue');
    });
    s.on('disconnect', () => {
      setConnected(false);
    });
    s.on('queue:updated', (snap: PublicQueueSnapshot) => {
      setQueueSnapshot(snap);
      setLatestOled(snap.oledPayload);
    });
    s.on('iot:token_called', (payload: OledDisplayPayload) => {
      setLatestOled(payload);
    });

    return () => {
      s.disconnect();
    };
  }, []);

  return (
    <SocketContext.Provider
      value={{ socket, connected, queueSnapshot, latestOled, refreshQueueSnapshot }}
    >
      {children}
    </SocketContext.Provider>
  );
};

export function useSocket(): SocketContextValue {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket must be used inside SocketProvider');
  return ctx;
}
