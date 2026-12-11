import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import Auth from './components/Auth';
import ProfileForm from './components/ProfileForm';
import PitchWall from './components/PitchWall';
import Showreels from './components/Showreels';
import AISearch from './components/AISearch';
import MessagesHub from './components/MessagesHub';

export default function App() {
  const [session, setSession] = useState(null);
  const [myProfile, setMyProfile] = useState(null);
  const [allProfiles, setAllProfiles] = useState([]);
  const [connections, setConnections] = useState([]);
  const [editingProfile, setEditingProfile] = useState(false);
  const [activeTab, setActiveTab] = useState('ai');
  const [selectedChatUserId, setSelectedChatUserId] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) loadData(session.user.id);
      else setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session) loadData(session.user.id);
      else {
        setMyProfile(null);
        setConnections([]);
        setLoading(false);
      }
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  const syncProfilesAndConnections = async (userId) => {
    const [{ data: everyone }, { data: conns }] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }),
      supabase
        .from('connection_requests')
        .select('*')
        .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
        .order('created_at', { ascending: false }),
    ]);

    if (everyone) setAllProfiles(everyone);
    if (conns) setConnections(conns);
  };

  const loadData = async (userId) => {
    setLoading(true);
    const { data: mine } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    await syncProfilesAndConnections(userId);

    setMyProfile(mine);
    setEditingProfile(false);
    setLoading(false);
  };

  // Realtime + fallback sync for new profiles & connection requests
  useEffect(() => {
    if (!session?.user?.id) return;
    const uid = session.user.id;

    const channel = supabase
      .channel(`live-sync-${uid}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'connection_requests' },
        () => syncProfilesAndConnections(uid)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'profiles' },
        () => syncProfilesAndConnections(uid)
      )
      .subscribe();

    const interval = setInterval(() => {
      syncProfilesAndConnections(uid);
    }, 4000);

    return () => {
      clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [session?.user?.id]);

  const handleSendRequest = async (receiverId) => {
    if (!session?.user?.id) return;
    const { error } = await supabase.from('connection_requests').insert({
      sender_id: session.user.id,
      receiver_id: receiverId,
      status: 'pending',
    });
    if (!error) await syncProfilesAndConnections(session.user.id);
  };

  const handleAcceptRequest = async (requestId) => {
    if (!session?.user?.id) return;
    await supabase
      .from('connection_requests')
      .update({ status: 'accepted' })
      .eq('id', requestId);
    await syncProfilesAndConnections(session.user.id);
  };

  const handleDeleteRequest = async (requestId) => {
    if (!session?.user?.id) return;
    await supabase.from('connection_requests').delete().eq('id', requestId);
    await syncProfilesAndConnections(session.user.id);
  };

  const handleOpenChat = (otherUserId) => {
    setSelectedChatUserId(otherUserId);
    setActiveTab('messages');
  };

  const renderConnectButton = (targetUserId) => {
    if (!session?.user?.id || targetUserId === session.user.id) {
      return (
        <div className="connect-row">
          <span className="connect-btn pending">Your Profile</span>
        </div>
      );
    }

    const conn = connections.find(
      (c) =>
        (c.sender_id === session.user.id && c.receiver_id === targetUserId) ||
        (c.sender_id === targetUserId && c.receiver_id === session.user.id)
    );

    if (!conn) {
      return (
        <div className="connect-row">
          <button
            type="button"
            className="connect-btn send"
            onClick={() => handleSendRequest(targetUserId)}
          >
            + Connect
          </button>
        </div>
      );
    }

    if (conn.status === 'accepted') {
      return (
        <div className="connect-row">
          <button
            type="button"
            className="connect-btn message"
            onClick={() => handleOpenChat(targetUserId)}
          >
            Message
          </button>
        </div>
      );
    }

    if (conn.sender_id === session.user.id) {
      return (
        <div className="connect-row">
          <span className="connect-btn pending">Request Sent</span>
        </div>
      );
    }

    return (
      <div className="connect-row">
        <button
          type="button"
          className="connect-btn accept"
          onClick={() => handleAcceptRequest(conn.id)}
        >
          Accept Request
        </button>
      </div>
    );
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
  };

  const incomingCount = session?.user?.id
    ? connections.filter(
        (c) => c.receiver_id === session.user.id && c.status === 'pending'
      ).length
    : 0;

  if (loading) {
    return (
      <div className="container" style={{ textAlign: 'center', marginTop: '80px' }}>
        Loading FilmCrew AI...
      </div>
    );
  }

  return (
    <>
      <nav className="navbar">
        <div className="brand">
          FILM<span>CREW</span> AI
        </div>
        {session && (
          <div className="nav-actions">
            {myProfile && (
              <button
                className="btn btn-secondary"
                onClick={() => setEditingProfile(!editingProfile)}
              >
                {editingProfile ? 'Back to App' : 'Edit Profile'}
              </button>
            )}
            <button className="btn btn-secondary" onClick={handleLogout}>
              Logout
            </button>
          </div>
        )}
      </nav>

      {!session ? (
        <Auth />
      ) : !myProfile || editingProfile ? (
        <ProfileForm
          user={session.user}
          existingProfile={myProfile}
          onSaved={() => loadData(session.user.id)}
        />
      ) : (
        <div className="container">
          <div className="tab-bar">
            <button
              className={`tab-btn ${activeTab === 'ai' ? 'active' : ''}`}
              onClick={() => setActiveTab('ai')}
            >
              AI Crew Search
            </button>
            <button
              className={`tab-btn ${activeTab === 'discover' ? 'active' : ''}`}
              onClick={() => setActiveTab('discover')}
            >
              Discover Crew
            </button>
            <button
              className={`tab-btn ${activeTab === 'pitch' ? 'active' : ''}`}
              onClick={() => setActiveTab('pitch')}
            >
              Pitch Wall
            </button>
            <button
              className={`tab-btn ${activeTab === 'reels' ? 'active' : ''}`}
              onClick={() => setActiveTab('reels')}
            >
              Showreels
            </button>
            <button
              className={`tab-btn ${activeTab === 'messages' ? 'active' : ''}`}
              onClick={() => setActiveTab('messages')}
            >
              Messages & Teams
              {incomingCount > 0 && (
                <span className="notif-badge">{incomingCount}</span>
              )}
            </button>
          </div>

          {activeTab === 'ai' && (
            <AISearch
              session={session}
              renderConnectButton={renderConnectButton}
            />
          )}

          {activeTab === 'discover' && (
            <>
              <div className="section-header">
                <div>
                  <h2>Discover Filmmakers ({allProfiles.length})</h2>
                  <p className="subtitle" style={{ marginBottom: 0 }}>
                    Logged in as <strong>{myProfile.full_name}</strong> ({myProfile.role})
                  </p>
                </div>
              </div>

              <div className="poster-grid">
                {allProfiles.map((p) => (
                  <div className="poster-card" key={p.id}>
                    <div>
                      <div className="poster-header">
                        {p.avatar_url ? (
                          <img
                            src={p.avatar_url}
                            alt={p.full_name}
                            className="poster-avatar"
                          />
                        ) : (
                          <div className="poster-avatar">
                            {p.full_name?.charAt(0).toUpperCase() || '?'}
                          </div>
                        )}
                        <div>
                          <span className="role-badge" style={{ marginBottom: '4px' }}>
                            {p.role}
                          </span>
                          <div className="poster-name" style={{ marginBottom: 0 }}>
                            {p.full_name}
                          </div>
                        </div>
                      </div>

                      <div className="poster-meta">
                        {p.city} • {p.experience_count} Projects
                      </div>
                      <p className="poster-bio">{p.bio}</p>
                      <div className="tag-row">
                        {(p.genres || []).map((g) => (
                          <span className="tag" key={g}>{g}</span>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="poster-footer">
                        <span className="fee-text">
                          {p.expected_fee === 0
                            ? 'Free Collab'
                            : `₹${p.expected_fee.toLocaleString('en-IN')}`}
                        </span>
                        <span style={{ color: '#a1a1aa' }}>{p.contact_info}</span>
                      </div>

                      {renderConnectButton(p.id)}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {activeTab === 'pitch' && <PitchWall user={session.user} />}
          {activeTab === 'reels' && (
            <Showreels user={session.user} myProfile={myProfile} />
          )}
          {activeTab === 'messages' && (
            <MessagesHub
              user={session.user}
              allProfiles={allProfiles}
              connections={connections}
              initialChatUserId={selectedChatUserId}
              onAcceptRequest={handleAcceptRequest}
              onDeleteRequest={handleDeleteRequest}
            />
          )}
        </div>
      )}
    </>
  );
}