import { useState } from 'react';

const AI_API_URL = import.meta.env.VITE_AI_API_URL || 'http://127.0.0.1:8000';

const EXAMPLE_PROMPTS = [
  'Need a thriller Director and DOP in Hyderabad under 30000',
  'Looking for Sci-Fi Editor and BGM Music Director free student collab',
  'Action short film Cinematographer and VFX Artist under 50k',
  'Dark suspense screenplay writer in Tirupati or Remote',
];

function getMatchClass(score) {
  if (score >= 70) return 'match-high';
  if (score >= 45) return 'match-mid';
  return 'match-low';
}

export default function AISearch({ session, renderConnectButton }) {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const runSearch = async (searchText) => {
    const q = (searchText ?? query).trim();
    if (!q) return;

    setQuery(q);
    setLoading(true);
    setError('');

    try {
      const response = await fetch(`${AI_API_URL}/api/ai-search`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ query: q }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || 'AI search failed.');
      }

      setResult(data);
    } catch (err) {
      setError(
        err.message === 'Failed to fetch'
          ? 'Could not reach the Python AI server at http://127.0.0.1:8000. Make sure uvicorn is running.'
          : err.message
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    runSearch(query);
  };

  const intent = result?.parsed_intent;
  const team = result?.optimal_team;

  return (
    <div>
      <div className="ai-search-box">
        <h2>Hybrid AI Crew Finder & Budget Optimizer</h2>
        <p className="subtitle" style={{ marginBottom: 0 }}>
          Describe your film, crafts needed, location, and budget in plain English — Scikit-Learn ML ranks every filmmaker with exact Match %
        </p>

        <form onSubmit={handleSubmit} className="ai-search-row">
          <input
            type="text"
            placeholder="e.g., Need a thriller DOP and BGM composer in Hyderabad under ₹30,000..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            required
          />
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Matching...' : 'Find Crew'}
          </button>
        </form>

        <div className="example-chips">
          {EXAMPLE_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              className="chip-btn"
              onClick={() => runSearch(prompt)}
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="error-msg">{error}</div>}

      {result && (
        <>
          <div className="intent-strip">
            <span className="engine-badge">{result.parser_used}</span>
            <span>
              <strong>Crafts:</strong>{' '}
              {intent?.roles?.length ? intent.roles.join(', ') : 'Any'}
            </span>
            <span>
              <strong>Genres:</strong>{' '}
              {intent?.genres?.length ? intent.genres.join(', ') : 'Any'}
            </span>
            <span>
              <strong>Budget:</strong>{' '}
              {intent?.max_budget === null || intent?.max_budget === undefined
                ? 'Flexible'
                : intent.max_budget === 0
                  ? 'Free / Student Collab'
                  : `₹${intent.max_budget.toLocaleString('en-IN')}`}
            </span>
            <span>
              <strong>Location:</strong> {intent?.city || 'Any'}
            </span>
          </div>

          {team?.budget_split?.length > 0 && (
            <div className="budget-panel">
              <h3>Recommended Optimal Team & Budget Split</h3>
              <div className="budget-summary-row">
                <div className="budget-stat">
                  <div className="budget-stat-label">Crew Assembled</div>
                  <div className="budget-stat-val">{team.members.length} Members</div>
                </div>
                <div className="budget-stat">
                  <div className="budget-stat-label">Total Crew Cost</div>
                  <div className="budget-stat-val">
                    ₹{team.total_cost.toLocaleString('en-IN')}
                  </div>
                </div>
                {team.max_budget !== null && team.max_budget !== undefined && (
                  <div className="budget-stat">
                    <div className="budget-stat-label">Budget Status</div>
                    <div
                      className="budget-stat-val"
                      style={{ color: team.within_budget ? '#4ade80' : '#f87171' }}
                    >
                      {team.within_budget
                        ? `Within Budget (₹${team.remaining_budget.toLocaleString('en-IN')} left)`
                        : `Over by ₹${Math.abs(team.remaining_budget).toLocaleString('en-IN')}`}
                    </div>
                  </div>
                )}
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table className="split-table">
                  <thead>
                    <tr>
                      <th>Requested Craft</th>
                      <th>Selected Filmmaker</th>
                      <th>Match %</th>
                      <th>Fee</th>
                      <th>Budget Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {team.budget_split.map((row, i) => (
                      <tr key={i}>
                        <td>{row.requested_role}</td>
                        <td>
                          <strong>{row.member_name}</strong> ({row.member_role})
                        </td>
                        <td>
                          <span className={`match-badge ${getMatchClass(row.match_percent)}`}>
                            {row.match_percent}%
                          </span>
                        </td>
                        <td>
                          {row.fee === 0
                            ? 'Free Collab'
                            : `₹${row.fee.toLocaleString('en-IN')}`}
                        </td>
                        <td>{row.share_percent}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="section-header">
            <div>
              <h3>ML Ranked Filmmakers ({result.ranked_profiles.length})</h3>
              <p className="subtitle" style={{ marginBottom: 0 }}>
                Sorted by TF-IDF Cosine Similarity + Craft, Genre, Budget & Location fit
              </p>
            </div>
          </div>

          {result.ranked_profiles.length === 0 ? (
            <div className="empty-state">No filmmaker profiles found in database.</div>
          ) : (
            <div className="poster-grid">
              {result.ranked_profiles.map((p) => (
                <div className="poster-card" key={p.id}>
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: '10px',
                      }}
                    >
                      <div className="poster-header" style={{ marginBottom: '8px' }}>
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

                      <span className={`match-badge ${getMatchClass(p.match_percent)}`}>
                        {p.match_percent}% Match
                      </span>
                    </div>

                    <div className="poster-meta">
                      {p.city} • {p.experience_count} Projects
                    </div>
                    <p className="poster-bio">{p.bio}</p>

                    {p.match_reasons?.length > 0 && (
                      <div className="reason-list">
                        {p.match_reasons.map((r, idx) => (
                          <span className="reason-pill" key={idx}>
                            {r}
                          </span>
                        ))}
                      </div>
                    )}

                    {p.score_breakdown && (
                      <div className="breakdown-grid">
                        <span>ML Similarity: {p.score_breakdown.ml_similarity}/40</span>
                        <span>Craft & Genre: {p.score_breakdown.craft_genre}/30</span>
                        <span>Budget Fit: {p.score_breakdown.budget_fit}/20</span>
                        <span>Loc & Exp: {p.score_breakdown.location_exp}/10</span>
                      </div>
                    )}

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

                    {renderConnectButton && renderConnectButton(p.id)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}