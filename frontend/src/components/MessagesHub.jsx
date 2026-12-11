import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';

function formatTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function MessagesHub({
  user,
  allProfiles,
  connections,
  initialChatUserId,
  onAcceptRequest,
  onDeleteRequest,
}) {
  const [subTab, setSubTab] = useState('direct');
  const [selectedUserId, setSelectedUserId] = useState(initialChatUserId || null);

  // Direct Messages State
  const [dmMessages, setDmMessages] = useState([]);
  const [dmText, setDmText] = useState('');

  // Team Groups State
  const [groups, setGroups] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState(null);
  const [groupMembersMap, setGroupMembersMap] = useState({});
  const [groupMessages, setGroupMessages] = useState([]);
  const [groupText, setGroupText] = useState('');

  // Create Group Form State
  const [showGroupForm, setShowGroupForm] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupGenre, setNewGroupGenre] = useState('Short Film');
  const [pickedMembers, setPickedMembers] = useState([]);
  const [creatingGroup, setCreatingGroup] = useState(false);

  const chatEndRef = useRef(null);

  const profileMap = useMemo(() => {
    const map = {};
    (allProfiles || []).forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [allProfiles]);

  const incomingRequests = useMemo(
    () =>
      connections.filter(
        (c) => c.receiver_id === user.id && c.status === 'pending'
      ),
    [connections, user.id]
  );

  const sentRequests = useMemo(
    () =>
      connections.filter(
        (c) => c.sender_id === user.id && c.status === 'pending'
      ),
    [connections, user.id]
  );

  const acceptedPeers = useMemo(() => {
    const ids = connections
      .filter((c) => c.status === 'accepted')
      .map((c) => (c.sender_id === user.id ? c.receiver_id : c.sender_id));
    return [...new Set(ids)].map(
      (id) =>
        profileMap[id] || {
          id,
          full_name: 'Filmmaker',
          role: 'Crew Member',
          city: '',
          contact_info: '',
          avatar_url: null,
        }
    );
  }, [connections, user.id, profileMap]);

  useEffect(() => {
    if (initialChatUserId) {
      setSelectedUserId(initialChatUserId);
      setSubTab('direct');
    }
  }, [initialChatUserId]);

  useEffect(() => {
    if (!selectedUserId && acceptedPeers.length > 0) {
      setSelectedUserId(acceptedPeers[0].id);
    }
  }, [acceptedPeers, selectedUserId]);

  // Load 1-on-1 Direct Messages + Realtime + 2s Fallback Sync
  useEffect(() => {
    if (!selectedUserId) {
      setDmMessages([]);
      return;
    }

    const fetchDMs = async () => {
      const { data } = await supabase
        .from('direct_messages')
        .select('*')
        .or(
          `and(sender_id.eq.${user.id},receiver_id.eq.${selectedUserId}),and(sender_id.eq.${selectedUserId},receiver_id.eq.${user.id})`
        )
        .order('created_at', { ascending: true });

      const next = data || [];
      setDmMessages((prev) => {
        if (
          prev.length === next.length &&
          prev[prev.length - 1]?.id === next[next.length - 1]?.id
        ) {
          return prev;
        }
        return next;
      });
    };

    fetchDMs();

    const channel = supabase
      .channel(`dm-${user.id}-${selectedUserId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'direct_messages' },
        (payload) => {
          const msg = payload.new;
          const isThisChat =
            (msg.sender_id === user.id && msg.receiver_id === selectedUserId) ||
            (msg.sender_id === selectedUserId && msg.receiver_id === user.id);

          if (isThisChat) {
            setDmMessages((prev) =>
              prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
            );
          }
        }
      )
      .subscribe();

    const timer = setInterval(fetchDMs, 2000);

    return () => {
      clearInterval(timer);
      supabase.removeChannel(channel);
    };
  }, [user.id, selectedUserId]);

  // Load User's Crew Groups
  const loadGroups = async () => {
    const { data: memberships } = await supabase
      .from('crew_group_members')
      .select('group_id')
      .eq('user_id', user.id);

    const groupIds = (memberships || []).map((m) => m.group_id);
    if (groupIds.length === 0) {
      setGroups([]);
      setGroupMembersMap({});
      return;
    }

    const { data: groupRows } = await supabase
      .from('crew_groups')
      .select('*')
      .in('id', groupIds)
      .order('created_at', { ascending: false });

    const { data: allMemberRows } = await supabase
      .from('crew_group_members')
      .select('*')
      .in('group_id', groupIds);

    const memberMap = {};
    (allMemberRows || []).forEach((row) => {
      if (!memberMap[row.group_id]) memberMap[row.group_id] = [];
      memberMap[row.group_id].push(row.user_id);
    });

    setGroups(groupRows || []);
    setGroupMembersMap(memberMap);
    if (!selectedGroupId && groupRows?.length > 0) {
      setSelectedGroupId(groupRows[0].id);
    }
  };

  useEffect(() => {
    loadGroups();
    const timer = setInterval(loadGroups, 5000);
    return () => clearInterval(timer);
  }, [user.id]);

  // Load Selected Group Messages + Realtime + 2s Fallback Sync
  useEffect(() => {
    if (!selectedGroupId) {
      setGroupMessages([]);
      return;
    }

    const fetchGroupMsgs = async () => {
      const { data } = await supabase
        .from('group_messages')
        .select('*')
        .eq('group_id', selectedGroupId)
        .order('created_at', { ascending: true });

      const next = data || [];
      setGroupMessages((prev) => {
        if (
          prev.length === next.length &&
          prev[prev.length - 1]?.id === next[next.length - 1]?.id
        ) {
          return prev;
        }
        return next;
      });
    };

    fetchGroupMsgs();

    const channel = supabase
      .channel(`group-${selectedGroupId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'group_messages',
          filter: `group_id=eq.${selectedGroupId}`,
        },
        (payload) => {
          const msg = payload.new;
          setGroupMessages((prev) =>
            prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
          );
        }
      )
      .subscribe();

    const timer = setInterval(fetchGroupMsgs, 2000);

    return () => {
      clearInterval(timer);
      supabase.removeChannel(channel);
    };
  }, [selectedGroupId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [dmMessages.length, groupMessages.length, subTab, selectedUserId, selectedGroupId]);

  const handleSendDM = async (e) => {
    e.preventDefault();
    const content = dmText.trim();
    if (!content || !selectedUserId) return;

    setDmText('');
    const { data } = await supabase
      .from('direct_messages')
      .insert({
        sender_id: user.id,
        receiver_id: selectedUserId,
        content,
      })
      .select()
      .single();

    if (data) {
      setDmMessages((prev) =>
        prev.some((m) => m.id === data.id) ? prev : [...prev, data]
      );
    }
  };

  const handleSendGroupMessage = async (e) => {
    e.preventDefault();
    const content = groupText.trim();
    if (!content || !selectedGroupId) return;

    setGroupText('');
    const { data } = await supabase
      .from('group_messages')
      .insert({
        group_id: selectedGroupId,
        sender_id: user.id,
        content,
      })
      .select()
      .single();

    if (data) {
      setGroupMessages((prev) =>
        prev.some((m) => m.id === data.id) ? prev : [...prev, data]
      );
    }
  };

  const togglePickedMember = (id) => {
    setPickedMembers((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;

    setCreatingGroup(true);
    const { data: created, error } = await supabase
      .from('crew_groups')
      .insert({
        name: newGroupName.trim(),
        project_genre: newGroupGenre.trim() || 'Short Film',
        created_by: user.id,
      })
      .select()
      .single();

    if (!error && created) {
      const uniqueMemberIds = [...new Set([user.id, ...pickedMembers])];
      await supabase.from('crew_group_members').insert(
        uniqueMemberIds.map((uid) => ({
          group_id: created.id,
          user_id: uid,
        }))
      );

      setNewGroupName('');
      setNewGroupGenre('Short Film');
      setPickedMembers([]);
      setShowGroupForm(false);
      setSelectedGroupId(created.id);
      await loadGroups();
    }
    setCreatingGroup(false);
  };

  const selectedPeer =
    acceptedPeers.find((p) => p.id === selectedUserId) || null;
  const selectedGroup = groups.find((g) => g.id === selectedGroupId);

  return (
    <div>
      <div className="action-bar">
        <div>
          <h2>Messages & Crew Teams</h2>
          <p className="subtitle" style={{ marginBottom: 0 }}>
            Accept collaboration requests, chat 1-on-1 in real time, and organize your film crew groups
          </p>
        </div>
      </div>

      <div className="sub-tab-row">
        <button
          className={`pill ${subTab === 'direct' ? 'active' : ''}`}
          onClick={() => setSubTab('direct')}
        >
          1-on-1 Chats ({acceptedPeers.length})
        </button>
        <button
          className={`pill ${subTab === 'groups' ? 'active' : ''}`}
          onClick={() => setSubTab('groups')}
        >
          Team Groups ({groups.length})
        </button>
        <button
          className={`pill ${subTab === 'requests' ? 'active' : ''}`}
          onClick={() => setSubTab('requests')}
        >
          Requests
          {incomingRequests.length > 0 && (
            <span className="notif-badge">{incomingRequests.length}</span>
          )}
        </button>
      </div>

      {/* 1-ON-1 DIRECT CHAT */}
      {subTab === 'direct' && (
        acceptedPeers.length === 0 ? (
          <div className="empty-state">
            No accepted connections yet. Go to <strong>AI Crew Search</strong> or{' '}
            <strong>Discover Crew</strong> and click <strong>+ Connect</strong> on a filmmaker!
          </div>
        ) : (
          <div className="chat-layout">
            <div className="chat-sidebar">
              {acceptedPeers.map((peer) => (
                <button
                  key={peer.id}
                  type="button"
                  className={`chat-list-item ${
                    selectedUserId === peer.id ? 'active' : ''
                  }`}
                  onClick={() => setSelectedUserId(peer.id)}
                >
                  {peer.avatar_url ? (
                    <img
                      src={peer.avatar_url}
                      alt={peer.full_name}
                      className="poster-avatar"
                      style={{ width: '38px', height: '38px', fontSize: '0.9rem' }}
                    />
                  ) : (
                    <div
                      className="poster-avatar"
                      style={{ width: '38px', height: '38px', fontSize: '0.9rem' }}
                    >
                      {peer.full_name?.charAt(0).toUpperCase() || '?'}
                    </div>
                  )}
                  <div style={{ overflow: 'hidden' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                      {peer.full_name}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: '#a1a1aa' }}>
                      {peer.role}
                    </div>
                  </div>
                </button>
              ))}
            </div>

            <div className="chat-window">
              {selectedPeer ? (
                <>
                  <div className="chat-header">
                    <div>
                      <strong>{selectedPeer.full_name}</strong>
                      <div style={{ fontSize: '0.78rem', color: '#a1a1aa' }}>
                        {selectedPeer.role}
                        {selectedPeer.city ? ` • ${selectedPeer.city}` : ''}
                      </div>
                    </div>
                    {selectedPeer.contact_info && (
                      <span className="tag">{selectedPeer.contact_info}</span>
                    )}
                  </div>

                  <div className="chat-messages">
                    {dmMessages.length === 0 ? (
                      <div style={{ color: '#a1a1aa', textAlign: 'center', marginTop: '40px' }}>
                        Say hello to start discussing your film project!
                      </div>
                    ) : (
                      dmMessages.map((m) => {
                        const isMine = m.sender_id === user.id;
                        return (
                          <div
                            key={m.id}
                            className={`msg-bubble ${isMine ? 'mine' : 'theirs'}`}
                          >
                            <div>{m.content}</div>
                            <div className="msg-time">{formatTime(m.created_at)}</div>
                          </div>
                        );
                      })
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  <form className="chat-input-bar" onSubmit={handleSendDM}>
                    <input
                      type="text"
                      placeholder={`Message ${selectedPeer.full_name}...`}
                      value={dmText}
                      onChange={(e) => setDmText(e.target.value)}
                    />
                    <button type="submit" className="btn btn-primary">
                      Send
                    </button>
                  </form>
                </>
              ) : (
                <div className="empty-state" style={{ margin: 'auto', border: 'none' }}>
                  Select a filmmaker from the left to chat.
                </div>
              )}
            </div>
          </div>
        )
      )}

      {/* TEAM GROUP CHATS */}
      {subTab === 'groups' && (
        <div>
          <div style={{ marginBottom: '16px' }}>
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: 'auto', padding: '10px 18px' }}
              onClick={() => setShowGroupForm(!showGroupForm)}
            >
              {showGroupForm ? 'Close Form' : '+ Create Crew Team Group'}
            </button>
          </div>

          {showGroupForm && (
            <div className="card" style={{ maxWidth: '100%', marginBottom: '20px' }}>
              <h3 style={{ marginBottom: '12px' }}>Create a New Film Crew Group</h3>
              <form onSubmit={handleCreateGroup}>
                <div className="grid-2">
                  <div className="form-group">
                    <label>Project / Group Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g., One Hour Short Film Crew"
                      value={newGroupName}
                      onChange={(e) => setNewGroupName(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label>Project Type / Genre</label>
                    <input
                      type="text"
                      placeholder="e.g., Sci-Fi Thriller Short"
                      value={newGroupGenre}
                      onChange={(e) => setNewGroupGenre(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label>Add Connected Crew Members</label>
                  {acceptedPeers.length === 0 ? (
                    <div style={{ fontSize: '0.84rem', color: '#a1a1aa' }}>
                      Accept connections first to add teammates (you can still create the group now).
                    </div>
                  ) : (
                    <div className="member-checkbox-list">
                      {acceptedPeers.map((peer) => (
                        <label className="member-checkbox" key={peer.id}>
                          <input
                            type="checkbox"
                            checked={pickedMembers.includes(peer.id)}
                            onChange={() => togglePickedMember(peer.id)}
                            style={{ width: 'auto' }}
                          />
                          <span>
                            <strong>{peer.full_name}</strong> ({peer.role})
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={creatingGroup}
                >
                  {creatingGroup ? 'Creating Group...' : 'Create Team Group'}
                </button>
              </form>
            </div>
          )}

          {groups.length === 0 ? (
            <div className="empty-state">
              No team groups yet. Click <strong>+ Create Crew Team Group</strong> to assemble your cast and crew in one room!
            </div>
          ) : (
            <div className="chat-layout">
              <div className="chat-sidebar">
                {groups.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    className={`chat-list-item ${
                      selectedGroupId === g.id ? 'active' : ''
                    }`}
                    onClick={() => setSelectedGroupId(g.id)}
                  >
                    <div
                      className="poster-avatar"
                      style={{ width: '38px', height: '38px', fontSize: '0.95rem' }}
                    >
                      🎬
                    </div>
                    <div style={{ overflow: 'hidden' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                        {g.name}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: '#a1a1aa' }}>
                        {g.project_genre} • {(groupMembersMap[g.id] || []).length} members
                      </div>
                    </div>
                  </button>
                ))}
              </div>

              <div className="chat-window">
                {selectedGroup ? (
                  <>
                    <div className="chat-header">
                      <div>
                        <strong>{selectedGroup.name}</strong>
                        <div style={{ fontSize: '0.78rem', color: '#a1a1aa' }}>
                          {(groupMembersMap[selectedGroup.id] || [])
                            .map((uid) => profileMap[uid]?.full_name)
                            .filter(Boolean)
                            .join(', ')}
                        </div>
                      </div>
                      <span className="role-badge" style={{ marginBottom: 0 }}>
                        {selectedGroup.project_genre}
                      </span>
                    </div>

                    <div className="chat-messages">
                      {groupMessages.length === 0 ? (
                        <div style={{ color: '#a1a1aa', textAlign: 'center', marginTop: '40px' }}>
                          Group created! Share script links, call sheets, or shoot dates here.
                        </div>
                      ) : (
                        groupMessages.map((m) => {
                          const isMine = m.sender_id === user.id;
                          const sender = profileMap[m.sender_id];
                          return (
                            <div
                              key={m.id}
                              className={`msg-bubble ${isMine ? 'mine' : 'theirs'}`}
                            >
                              {!isMine && (
                                <div className="msg-sender">
                                  {sender?.full_name || 'Member'} ({sender?.role || 'Crew'})
                                </div>
                              )}
                              <div>{m.content}</div>
                              <div className="msg-time">{formatTime(m.created_at)}</div>
                            </div>
                          );
                        })
                      )}
                      <div ref={chatEndRef} />
                    </div>

                    <form
                      className="chat-input-bar"
                      onSubmit={handleSendGroupMessage}
                    >
                      <input
                        type="text"
                        placeholder={`Message ${selectedGroup.name}...`}
                        value={groupText}
                        onChange={(e) => setGroupText(e.target.value)}
                      />
                      <button type="submit" className="btn btn-primary">
                        Send
                      </button>
                    </form>
                  </>
                ) : (
                  <div className="empty-state" style={{ margin: 'auto', border: 'none' }}>
                    Select a team group to view messages.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* CONNECTION REQUESTS */}
      {subTab === 'requests' && (
        <div>
          <h3 style={{ marginBottom: '12px' }}>
            Incoming Requests ({incomingRequests.length})
          </h3>
          {incomingRequests.length === 0 ? (
            <div className="empty-state" style={{ marginBottom: '24px' }}>
              No incoming collaboration requests right now.
            </div>
          ) : (
            incomingRequests.map((req) => {
              const sender = profileMap[req.sender_id];
              return (
                <div className="request-card" key={req.id}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {sender?.avatar_url ? (
                      <img
                        src={sender.avatar_url}
                        alt={sender.full_name}
                        className="poster-avatar"
                        style={{ width: '46px', height: '46px' }}
                      />
                    ) : (
                      <div
                        className="poster-avatar"
                        style={{ width: '46px', height: '46px' }}
                      >
                        {sender?.full_name?.charAt(0).toUpperCase() || '?'}
                      </div>
                    )}
                    <div>
                      <div style={{ fontWeight: 700 }}>
                        {sender?.full_name || 'Filmmaker'}
                      </div>
                      <div style={{ fontSize: '0.82rem', color: '#a1a1aa' }}>
                        {sender?.role || 'Crew Member'}
                        {sender?.city ? ` • ${sender.city}` : ''}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      className="connect-btn accept"
                      onClick={async () => {
                        await onAcceptRequest(req.id);
                        setSelectedUserId(req.sender_id);
                        setSubTab('direct');
                      }}
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      className="delete-btn"
                      onClick={() => onDeleteRequest(req.id)}
                    >
                      Decline
                    </button>
                  </div>
                </div>
              );
            })
          )}

          <h3 style={{ margin: '24px 0 12px' }}>
            Sent Requests ({sentRequests.length})
          </h3>
          {sentRequests.length === 0 ? (
            <div className="empty-state">No pending sent requests.</div>
          ) : (
            sentRequests.map((req) => {
              const receiver = profileMap[req.receiver_id];
              return (
                <div className="request-card" key={req.id}>
                  <div>
                    <div style={{ fontWeight: 700 }}>
                      {receiver?.full_name || 'Filmmaker'}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: '#a1a1aa' }}>
                      {receiver?.role || 'Crew Member'} • Pending approval
                    </div>
                  </div>
                  <button
                    type="button"
                    className="delete-btn"
                    onClick={() => onDeleteRequest(req.id)}
                  >
                    Cancel Request
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}