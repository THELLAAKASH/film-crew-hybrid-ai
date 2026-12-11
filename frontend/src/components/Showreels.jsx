import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

function getYouTubeId(url) {
  if (!url) return null;
  const match = url.match(
    /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
  );
  return match ? match[1] : null;
}

export default function Showreels({ user, myProfile }) {
  const [reels, setReels] = useState([]);
  const [showForm, setShowForm] = useState(false);

  const [title, setTitle] = useState('');
  const [craft, setCraft] = useState(myProfile?.role || 'Director');
  const [videoUrl, setVideoUrl] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchReels();
  }, []);

  const fetchReels = async () => {
    setLoading(true);
    const { data, error: fetchError } = await supabase
      .from('showreels')
      .select('*, profiles(full_name, role, city, avatar_url, contact_info)')
      .order('created_at', { ascending: false });

    if (!fetchError) setReels(data || []);
    setLoading(false);
  };

  const handleAddReel = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');

    const { error: insertError } = await supabase.from('showreels').insert({
      user_id: user.id,
      title: title.trim(),
      craft: craft.trim(),
      video_url: videoUrl.trim(),
      description: description.trim(),
    });

    setSubmitting(false);

    if (insertError) {
      setError(insertError.message);
      return;
    }

    setTitle('');
    setVideoUrl('');
    setDescription('');
    setShowForm(false);
    fetchReels();
  };

  const handleToggleLike = async (reel) => {
    const likedBy = reel.liked_by || [];
    const hasLiked = likedBy.includes(user.id);

    const updatedLikedBy = hasLiked
      ? likedBy.filter((id) => id !== user.id)
      : [...likedBy, user.id];

    const updatedLikes = updatedLikedBy.length;

    setReels((prev) =>
      prev.map((r) =>
        r.id === reel.id
          ? { ...r, likes: updatedLikes, liked_by: updatedLikedBy }
          : r
      )
    );

    await supabase
      .from('showreels')
      .update({ likes: updatedLikes, liked_by: updatedLikedBy })
      .eq('id', reel.id);
  };

  const handleDelete = async (reelId) => {
    await supabase.from('showreels').delete().eq('id', reelId);
    setReels((prev) => prev.filter((r) => r.id !== reelId));
  };

  return (
    <div>
      <div className="action-bar">
        <div>
          <h2>Showreel Feed ({reels.length})</h2>
          <p className="subtitle" style={{ marginBottom: 0 }}>
            Watch short films, cinematography reels, edits, and BGM demos directly here
          </p>
        </div>
        <button
          className="btn btn-primary"
          onClick={() => setShowForm(!showForm)}
        >
          {showForm ? 'Close Form' : '+ Share Showreel'}
        </button>
      </div>

      {showForm && (
        <div className="card" style={{ marginBottom: '24px', maxWidth: '100%' }}>
          <h3 style={{ marginBottom: '14px' }}>Add Your Showreel or Short Film</h3>
          {error && <div className="error-msg">{error}</div>}

          <form onSubmit={handleAddReel}>
            <div className="grid-2">
              <div className="form-group">
                <label>Reel / Video Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Dark Thriller Lighting Test"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>Craft Showcased *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Cinematography, Editing, BGM, Acting"
                  value={craft}
                  onChange={(e) => setCraft(e.target.value)}
                />
              </div>
            </div>

            <div className="form-group">
              <label>Video Link * (YouTube, YouTube Shorts, Instagram Reel, or Drive)</label>
              <input
                type="url"
                required
                placeholder="https://youtube.com/watch?v=... or https://youtube.com/shorts/..."
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label>Short Note (Optional)</label>
              <textarea
                rows={2}
                maxLength={180}
                placeholder="Tools used, camera/software, or your role in this clip..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <button className="btn btn-primary" type="submit" disabled={submitting}>
              {submitting ? 'Posting...' : 'Post to Showreel Feed'}
            </button>
          </form>
        </div>
      )}

      {loading ? (
        <div className="empty-state">Loading showreels...</div>
      ) : reels.length === 0 ? (
        <div className="empty-state">
          No showreels posted yet. Click "+ Share Showreel" to drop a YouTube or Reel link!
        </div>
      ) : (
        <div className="pitch-grid">
          {reels.map((r) => {
            const ytId = getYouTubeId(r.video_url);
            const hasLiked = (r.liked_by || []).includes(user.id);
            const author = r.profiles;

            return (
              <div className="reel-card" key={r.id}>
                <div>
                  <div className="poster-header">
                    {author?.avatar_url ? (
                      <img
                        src={author.avatar_url}
                        alt={author.full_name}
                        className="poster-avatar"
                        style={{ width: '42px', height: '42px', fontSize: '1rem' }}
                      />
                    ) : (
                      <div
                        className="poster-avatar"
                        style={{ width: '42px', height: '42px', fontSize: '1rem' }}
                      >
                        {author?.full_name?.charAt(0).toUpperCase() || '?'}
                      </div>
                    )}
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                        {author?.full_name || 'Filmmaker'}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: '#a1a1aa' }}>
                        {author?.role} • {author?.city}
                      </div>
                    </div>
                  </div>

                  {ytId ? (
                    <div className="video-wrapper">
                      <iframe
                        src={`https://www.youtube.com/embed/${ytId}`}
                        title={r.title}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    </div>
                  ) : (
                    <div className="external-reel-box">
                      <div style={{ color: '#d4d4d8', fontSize: '0.9rem' }}>
                        External Showreel Link
                      </div>
                      <a
                        href={r.video_url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Watch Reel ↗
                      </a>
                    </div>
                  )}

                  <div style={{ marginTop: '12px' }}>
                    <span className="role-badge">{r.craft}</span>
                    <div className="pitch-title">{r.title}</div>
                    {r.description && (
                      <p className="pitch-logline" style={{ marginBottom: 0 }}>
                        {r.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="card-footer-actions">
                  <button
                    type="button"
                    className={`clap-btn ${hasLiked ? 'active' : ''}`}
                    onClick={() => handleToggleLike(r)}
                  >
                    🔥 {r.likes || 0} Likes
                  </button>

                  {r.user_id === user.id && (
                    <button
                      type="button"
                      className="delete-btn"
                      onClick={() => handleDelete(r.id)}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}