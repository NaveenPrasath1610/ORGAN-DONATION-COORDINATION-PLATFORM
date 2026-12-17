import { FormEvent, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { Lock, MessageSquare, Plus, Send } from 'lucide-react';
import {
  ChannelMessage,
  ChannelType,
  CoordinationChannel,
  MessagePriority,
  UserProfile,
} from '../types/clinical';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  createCoordinationChannel,
  sendChannelMessage,
} from '../lib/clinicalService';

interface SecureChannelsProps {
  user: User;
  profile: UserProfile;
  channels: CoordinationChannel[];
  activeChannelId: string;
  onSelectChannel: (id: string) => void;
}

export function SecureChannels({
  user,
  profile,
  channels,
  activeChannelId,
  onSelectChannel,
}: SecureChannelsProps) {
  const [messages, setMessages] = useState<ChannelMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [draft, setDraft] = useState('');
  const [priority, setPriority] = useState<MessagePriority>('routine');
  const [sending, setSending] = useState(false);

  const [showNewChannel, setShowNewChannel] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<ChannelType>('procurement');
  const [newOrganCode, setNewOrganCode] = useState('');
  const [newInitialMessage, setNewInitialMessage] = useState('');
  const [creatingChannel, setCreatingChannel] = useState(false);

  const selectedChannel =
    channels.find((c) => c.id === activeChannelId) || channels[0] || null;

  useEffect(() => {
    if (!selectedChannel) {
      setMessages([]);
      return;
    }

    setLoadingMessages(true);
    const path = `channels/${selectedChannel.id}/messages`;
    const q = query(
      collection(db, path),
      orderBy('createdAt', 'asc'),
      limit(100)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: ChannelMessage[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChannelMessage, 'id'>),
        }));
        setMessages(list);
        setLoadingMessages(false);
      },
      (error) => {
        setLoadingMessages(false);
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );

    return unsubscribe;
  }, [selectedChannel?.id]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedChannel || !draft.trim()) return;
    setSending(true);
    try {
      await sendChannelMessage(selectedChannel.id, user, profile, draft, priority);
      setDraft('');
      setPriority('routine');
    } finally {
      setSending(false);
    }
  };

  const handleCreateChannel = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newInitialMessage.trim()) return;
    setCreatingChannel(true);
    try {
      const id = await createCoordinationChannel(user, profile, {
        title: newTitle,
        channelType: newType,
        organCode: newOrganCode,
        initialMessage: newInitialMessage,
      });
      setNewTitle('');
      setNewOrganCode('');
      setNewInitialMessage('');
      setShowNewChannel(false);
      onSelectChannel(id);
    } finally {
      setCreatingChannel(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Secure Clinical Coordination Channels
          </h2>
          <p className="text-sm text-slate-500">
            Immutable, participant-gated dispatch threads linking procurement
            teams, surgical centers, and coordinators.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowNewChannel((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Coordination Channel
        </button>
      </div>

      {showNewChannel && (
        <form
          onSubmit={handleCreateChannel}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
            <h3 className="text-sm font-semibold text-slate-900">
              Open Secure Coordination Channel
            </h3>
            <button
              type="button"
              onClick={() => setShowNewChannel(false)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Cancel
            </button>
          </div>
          <div className="grid sm:grid-cols-3 gap-4">
            <label className="block text-xs font-medium text-slate-700 sm:col-span-2">
              Channel Title
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Flight Logistics · ORG-9042 Boston to Baltimore"
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Channel Scope
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as ChannelType)}
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              >
                <option value="procurement">Procurement Dispatch</option>
                <option value="allocation">Surgical Allocation</option>
                <option value="regional_ops">Regional Operations</option>
              </select>
            </label>
          </div>
          <div className="grid sm:grid-cols-3 gap-4">
            <label className="block text-xs font-medium text-slate-700">
              Organ Reference Code (Optional)
              <input
                type="text"
                value={newOrganCode}
                onChange={(e) => setNewOrganCode(e.target.value.toUpperCase())}
                placeholder="e.g. ORG-9042"
                className="mt-1 w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700 sm:col-span-2">
              Initial Dispatch Note
              <input
                type="text"
                required
                value={newInitialMessage}
                onChange={(e) => setNewInitialMessage(e.target.value)}
                placeholder="Confirm surgical team readiness and transport window..."
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              />
            </label>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creatingChannel}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md"
            >
              {creatingChannel ? 'Creating...' : 'Create Channel'}
            </button>
          </div>
        </form>
      )}

      {/* Channel Split Workspace */}
      <div className="grid lg:grid-cols-12 bg-white border border-slate-200 rounded-lg overflow-hidden min-h-[540px]">
        {/* Channel List */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 divide-y divide-slate-200">
          <div className="px-4 py-3 bg-slate-50/70 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">
              Active Channels
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {channels.length}
            </span>
          </div>

          {channels.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500">
              No coordination channels active yet.
            </div>
          ) : (
            channels.map((ch) => {
              const isSelected = selectedChannel?.id === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => onSelectChannel(ch.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors block ${
                    isSelected ? 'bg-teal-50/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-sm font-semibold text-slate-900 truncate">
                      {ch.title}
                    </span>
                    <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </div>
                  <div className="text-xs text-slate-500 mb-1">
                    {ch.channelType.replace('_', ' ')}
                    {ch.organCode ? ` · ${ch.organCode}` : ''}
                  </div>
                  <p className="text-xs text-slate-600 truncate">
                    {ch.lastMessagePreview}
                  </p>
                </button>
              );
            })
          )}
        </div>

        {/* Message Feed + Composer */}
        <div className="lg:col-span-8 flex flex-col">
          {selectedChannel ? (
            <>
              <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    {selectedChannel.title}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedChannel.channelType.replace('_', ' ')} · Immutable
                    audit trail · Verified clinical participants
                  </p>
                </div>
                <span className="text-xs font-mono text-emerald-700 font-medium">
                  {selectedChannel.status.toUpperCase()}
                </span>
              </div>

              <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[420px]">
                {loadingMessages ? (
                  <p className="text-sm text-slate-500">
                    Loading encrypted channel messages...
                  </p>
                ) : messages.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500">
                    No messages logged in this channel yet.
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isSelf = msg.senderUid === user.uid;
                    const timeStr = msg.createdAt?.toDate
                      ? msg.createdAt.toDate().toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : 'Pending';
                    return (
                      <div
                        key={msg.id}
                        className={`p-3.5 rounded-md border ${
                          isSelf
                            ? 'bg-teal-50/40 border-teal-200/80 ml-6'
                            : 'bg-slate-50/70 border-slate-200 mr-6'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-1.5">
                          <div className="text-slate-700">
                            <span className="font-semibold text-slate-900">
                              {msg.senderName}
                            </span>
                            <span className="text-slate-400 mx-1.5">·</span>
                            <span>{msg.senderHospital || msg.senderRole}</span>
                          </div>
                          <div className="flex items-center gap-2 font-mono">
                            {msg.priority !== 'routine' && (
                              <span
                                className={
                                  msg.priority === 'critical'
                                    ? 'text-rose-700 font-semibold'
                                    : 'text-amber-700 font-semibold'
                                }
                              >
                                {msg.priority.toUpperCase()}
                              </span>
                            )}
                            <span className="text-slate-500 tabular-nums">
                              {timeStr}
                            </span>
                          </div>
                        </div>
                        <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                          {msg.body}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={handleSend}
                className="p-4 border-t border-slate-200 bg-slate-50/40 flex flex-wrap items-center gap-3"
              >
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as MessagePriority)}
                  aria-label="Message priority"
                  className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-md"
                >
                  <option value="routine">Routine</option>
                  <option value="urgent">Urgent</option>
                  <option value="critical">Critical</option>
                </select>
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={2000}
                  placeholder="Enter clinical update, cross-clamp timing, or OR confirmation..."
                  className="flex-1 min-w-[200px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <Send className="w-4 h-4" />
                  {sending ? 'Sending...' : 'Send'}
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-slate-500">
              <MessageSquare className="w-8 h-8 text-slate-300 mb-3" />
              <p className="text-sm">
                Select an active channel on the left or create a new coordination
                channel.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
