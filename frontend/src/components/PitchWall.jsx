import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const GENRES = [
  'All',
  'Thriller',
  'Action',
  'Comedy',
  'Drama',
  'Horror',
  'Romance',
  'Sci-Fi',
  'Documentary',
];

export default function PitchWall({ user }) {
  const [pitches, setPitches] = useState([]);
  const [selectedGenre, setSelectedGenre] = useState('All');
  const [showForm, setShowForm] = useState(false);

  const [title, setTitle] = useState('');
  const [genre, setGenre] = useState('Thriller');
  const [logline, setLogline] = useState('');
  const [lookingFor, setLookingFor] = useState('');
  const [budgetRange, setBudgetRange] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchPitches();
  }, []);

  const fetchPitches = async () => {
    setLoading(true);
    const { data, error: fetchError } = await supabase
      .from('pitch_wall')
      .select('*, profiles(full_name, role, city, avatar_url, contact_info)')
      .order('created_at', { ascending: false });

    if (!fetchError) setPitches(data || []);
    setLoading(false);
  };

  const handleCreatePitch = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');

    const { error: insertError } = await supabase.from('pitch_wall').insert({
      user_id: user.id,
      title: title.trim(),
      genre,
      logline: logline.trim(),
      looking_for: lookingFor.trim(),
      budget_range: budgetRange.trim() || 'Zero Budget / Collab',
    });

    setSubmitting(false);

    if (insertError) {
      setError(insertError.message);
      return;
    }

    setTitle('');
    setLogline('');
    setLookingFor('');
    setBudgetRange('');
    setShowForm(false);
    fetchPitches();
  };

  const handleToggleClap = async (pitch) => {
    const clappedBy = pitch.clapped_by || [];
    const hasClapped = clappedBy.includes(user.id);

    const updatedClappedBy = hasClapped
      ? clappedBy.filter((id) => id !== user.id)
      : [...clappedBy, user.id];

    const updatedClaps = updatedClappedBy.length;

    setPitches((prev) =>
      prev.map((p) =>
        p.id === pitch.id
          ? { ...p, claps: updatedClaps, clapped_by: updatedClappedBy }
          : p
      )
    );

    await supabase
      .from('pitch_wall')
      .update({ claps: updatedClaps, clapped_by: updatedClappedBy })
      .eq('id', pitch.id);
  };

  const handleDelete = async (pitchId) => {
    await supabase.from('pitch_wall').delete().eq('id', pitchId);
    setPitches((prev) => prev.filter((p) => p.id !== pitchId));
  };

  const visiblePitches =
    selectedGenre === 'All'
      ? pitches
      : pitches.filter((p) => p.genre === selectedGenre);

  return (
    <div>
      <div className="action-bar">
        <div>
          <h2>Pitch Wall ({visiblePitches.length})</h2>
          <p className="subtitle" style={{ marginBottom: 0 }}>
            Share 2-line movie concepts and find crew who vibe with your story
          </p>
        </div>
        <button
          className="btn btn-primary"
          onClick={() => setShowForm(!showForm)}
        >
          {showForm ? 'Close Form' : '+ Post a Pitch'}
        </button>
      </div>

      {showForm && (
        <div className="card" style={{ marginBottom: '24px', maxWidth: '100%' }}>
          <h3 style={{ marginBottom: '14px' }}>Pitch Your Film Idea</h3>
          {error && <div className="error-msg">{error}</div>}

          <form onSubmit={handleCreatePitch}>
            <div className="grid-2">
              <div className="form-group">
                <label>Working Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., One Hour"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>Genre *</label>
                <select value={genre} onChange={(e) => setGenre(e.target.value)}>
                  {GENRES.filter((g) => g !== 'All').map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-group">
              <label>2-Line Logline * (Max 240 characters)</label>
              <textarea
                rows={3}
                maxLength={240}
                required
                placeholder="Describe your hook, conflict, and twist in 2 punchy lines..."
                value={logline}
                onChange={(e) => setLogline(e.target.value)}
              />
            </div>

            <div className="grid-2">
              <div className="form-group">
                <label>Crew Needed *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Cinematographer, Editor, BGM Composer"
                  value={lookingFor}
                  onChange={(e) => setLookingFor(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>Estimated Budget / Model</label>
                <input
                  type="text"
                  placeholder="e.g., ₹20,000 or Free Student Collab"
                  value={budgetRange}
                  onChange={(e) => setBudgetRange(e.target.value)}
                />
              </div>
            </div>

            <button className="btn btn-primary" type="submit" disabled={submitting}>
              {submitting ? 'Publishing...' : 'Publish Pitch'}
            </button>
          </form>
        </div>
      )}

      <div className="genre-pills" style={{ marginBottom: '20px' }}>
        {GENRES.map((g) => (
          <button
            key={g}
            type="button"
            className={`pill ${selectedGenre === g ? 'active' : ''}`}
            onClick={() => setSelectedGenre(g)}
          >
            {g}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="empty-state">Loading pitches...</div>
      ) : visiblePitches.length === 0 ? (
        <div className="empty-state">
          No pitches in this genre yet. Click "+ Post a Pitch" to drop the first idea!
        </div>
      ) : (
        <div className="pitch-grid">
          {visiblePitches.map((p) => {
            const hasClapped = (p.clapped_by || []).includes(user.id);
            const author = p.profiles;
            return (
              <div className="pitch-card" key={p.id}>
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

                  <span className="role-badge">{p.genre}</span>
                  <div className="pitch-title">{p.title}</div>
                  <p className="pitch-logline">{p.logline}</p>

                  <div className="pitch-needs">
                    <strong>Looking For:</strong> {p.looking_for}
                    <div style={{ marginTop: '4px', color: '#d4d4d8' }}>
                      <strong>Budget:</strong> {p.budget_range}
                    </div>
                  </div>
                </div>

                <div className="card-footer-actions">
                  <button
                    type="button"
                    className={`clap-btn ${hasClapped ? 'active' : ''}`}
                    onClick={() => handleToggleClap(p)}
                  >
                    👏 {p.claps || 0} Claps
                  </button>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ fontSize: '0.82rem', color: '#a1a1aa' }}>
                      {author?.contact_info}
                    </span>
                    {p.user_id === user.id && (
                      <button
                        type="button"
                        className="delete-btn"
                        onClick={() => handleDelete(p.id)}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}