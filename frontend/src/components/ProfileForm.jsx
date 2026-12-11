import { useState } from 'react';
import { supabase } from '../lib/supabase';

const CRAFTS_24 = [
  'Director',
  'Producer',
  'Story & Screenplay Writer',
  'Dialogue Writer',
  'Cinematographer (DOP)',
  'Editor',
  'Music Director',
  'Lyricist',
  'Playback Singer',
  'Actor / Artist',
  'Art Director / Production Designer',
  'Costume Designer',
  'Makeup Artist',
  'Hair Stylist',
  'Stunt Master / Action Choreographer',
  'Dance Choreographer',
  'Sound Designer / Audiographer',
  'Dubbing Artist',
  'VFX / CGI Artist',
  'DI / Colorist',
  'Production Manager / Executive',
  'Still Photographer',
  'Publicity & Poster Designer',
  'Lightman / Gaffer',
];

const GENRES = [
  'Thriller',
  'Action',
  'Comedy',
  'Drama',
  'Horror',
  'Romance',
  'Sci-Fi',
  'Documentary',
];

const CITY_SUGGESTIONS = [
  'Hyderabad',
  'Tirupati',
  'Puttur',
  'Vijayawada',
  'Visakhapatnam',
  'Chennai',
  'Bengaluru',
  'Mumbai',
  'Remote',
];

export default function ProfileForm({ user, existingProfile, onSaved }) {
  const isStandardCraft = existingProfile?.role
    ? CRAFTS_24.includes(existingProfile.role)
    : true;

  const [fullName, setFullName] = useState(existingProfile?.full_name || '');
  const [role, setRole] = useState(
    existingProfile?.role
      ? isStandardCraft
        ? existingProfile.role
        : 'Other'
      : 'Director'
  );
  const [customRole, setCustomRole] = useState(
    existingProfile?.role && !isStandardCraft ? existingProfile.role : ''
  );
  const [genres, setGenres] = useState(existingProfile?.genres || ['Thriller']);
  const [experienceCount, setExperienceCount] = useState(
    existingProfile?.experience_count !== undefined
      ? String(existingProfile.experience_count)
      : '0'
  );
  const [expectedFee, setExpectedFee] = useState(
    existingProfile?.expected_fee !== undefined
      ? String(existingProfile.expected_fee)
      : '0'
  );
  const [city, setCity] = useState(existingProfile?.city || '');
  const [bio, setBio] = useState(existingProfile?.bio || '');
  const [portfolioUrl, setPortfolioUrl] = useState(
    existingProfile?.portfolio_url || ''
  );
  const [contactInfo, setContactInfo] = useState(
    existingProfile?.contact_info || ''
  );

  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState(
    existingProfile?.avatar_url || ''
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const toggleGenre = (g) => {
    setGenres((prev) =>
      prev.includes(g) ? prev.filter((item) => item !== g) : [...prev, g]
    );
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file (JPG, PNG, or WEBP).');
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setError('Image size must be under 2 MB.');
      return;
    }

    setError('');
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const finalRole = role === 'Other' ? customRole.trim() : role;
    if (!finalRole) {
      setError('Please enter your craft or role.');
      return;
    }

    if (genres.length === 0) {
      setError('Please select at least one genre.');
      return;
    }

    if (!city.trim()) {
      setError('Please enter your location.');
      return;
    }

    setLoading(true);
    setError('');

    let finalAvatarUrl = existingProfile?.avatar_url || null;

    if (avatarFile) {
      const fileExt = avatarFile.name.split('.').pop();
      const filePath = `${user.id}/${Date.now()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(filePath, avatarFile, { upsert: true });

      if (uploadError) {
        setError(`Photo upload failed: ${uploadError.message}`);
        setLoading(false);
        return;
      }

      const { data: urlData } = supabase.storage
        .from('avatars')
        .getPublicUrl(filePath);

      finalAvatarUrl = urlData.publicUrl;
    }

    const { error: upsertError } = await supabase.from('profiles').upsert({
      id: user.id,
      full_name: fullName.trim(),
      role: finalRole,
      genres,
      experience_count: Math.max(0, parseInt(experienceCount, 10) || 0),
      expected_fee: Math.max(0, parseInt(expectedFee, 10) || 0),
      city: city.trim(),
      bio: bio.trim(),
      portfolio_url: portfolioUrl.trim(),
      contact_info: contactInfo.trim(),
      avatar_url: finalAvatarUrl,
      is_available: true,
    });

    setLoading(false);

    if (upsertError) {
      setError(upsertError.message);
    } else {
      onSaved();
    }
  };

  return (
    <div className="container">
      <div className="card">
        <h2>{existingProfile ? 'Update Filmmaker Profile' : 'Complete Your Profile'}</h2>
        <p className="subtitle">
          Fill in your craft, skills, and budget details for accurate AI crew matching
        </p>

        {error && <div className="error-msg">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Profile Photo (Optional)</label>
            <div className="avatar-upload-row">
              {avatarPreview ? (
                <img
                  src={avatarPreview}
                  alt="Profile Preview"
                  className="avatar-preview"
                />
              ) : (
                <div className="avatar-preview">
                  {fullName ? fullName.charAt(0).toUpperCase() : '?'}
                </div>
              )}

              <div className="avatar-upload-controls">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                />
                <div className="avatar-hint">JPG, PNG, or WEBP (Max 2 MB)</div>
              </div>
            </div>
          </div>

          <div className="form-group">
            <label>Full Name *</label>
            <input
              type="text"
              required
              placeholder="e.g., Ravi Kumar"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>

          <div className="grid-2">
            <div className="form-group">
              <label>Primary Craft / Role (24 Crafts) *</label>
              <select value={role} onChange={(e) => setRole(e.target.value)}>
                {CRAFTS_24.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
                <option value="Other">Other (Type Manually)</option>
              </select>
            </div>

            <div className="form-group">
              <label>City / Location *</label>
              <input
                type="text"
                list="city-suggestions"
                required
                placeholder="Type any city, town, or Remote"
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
              <datalist id="city-suggestions">
                {CITY_SUGGESTIONS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
          </div>

          {role === 'Other' && (
            <div className="form-group">
              <label>Enter Your Craft / Role Manually *</label>
              <input
                type="text"
                required
                placeholder="e.g., Assistant Director, Foley Artist, Drone Operator"
                value={customRole}
                onChange={(e) => setCustomRole(e.target.value)}
              />
            </div>
          )}

         <div className="grid-2">
            <div className="form-group">
              <label>Projects / Works Completed *</label>
              <input
                type="text"
                inputMode="numeric"
                required
                placeholder="e.g., 2"
                value={experienceCount}
                onChange={(e) =>
                  setExperienceCount(e.target.value.replace(/\D/g, ''))
                }
              />
            </div>

            <div className="form-group">
              <label>Expected Fee in ₹ (Enter 0 for Free Collab) *</label>
              <input
                type="text"
                inputMode="numeric"
                required
                placeholder="e.g., 0 or 15000"
                value={expectedFee}
                onChange={(e) =>
                  setExpectedFee(e.target.value.replace(/\D/g, ''))
                }
              />
            </div>
          </div>

          <div className="form-group">
            <label>Preferred Genres * (Select one or more)</label>
            <div className="genre-pills">
              {GENRES.map((g) => (
                <button
                  type="button"
                  key={g}
                  className={`pill ${genres.includes(g) ? 'active' : ''}`}
                  onClick={() => toggleGenre(g)}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          <div className="form-group">
            <label>Skills & Creative Bio * (Max 150 characters)</label>
            <textarea
              rows={3}
              maxLength={150}
              required
              placeholder="e.g., Dark suspense BGM, Premiere Pro editing, thriller screenplay..."
              value={bio}
              onChange={(e) => setBio(e.target.value)}
            />
          </div>

          <div className="grid-2">
            <div className="form-group">
              <label>Portfolio / Showreel Link (Optional)</label>
              <input
                type="url"
                placeholder="https://youtube.com/..."
                value={portfolioUrl}
                onChange={(e) => setPortfolioUrl(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label>Instagram / Contact *</label>
              <input
                type="text"
                required
                placeholder="@your_handle or phone number"
                value={contactInfo}
                onChange={(e) => setContactInfo(e.target.value)}
              />
            </div>
          </div>

          <button className="btn btn-primary" type="submit" disabled={loading}>
            {loading ? 'Saving Profile...' : 'Save Filmmaker Profile'}
          </button>
        </form>
      </div>
    </div>
  );
}