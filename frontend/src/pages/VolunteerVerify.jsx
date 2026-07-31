import React, { useState } from 'react';
import client from '../api/client';

const DOC_TYPES = [
  { value: 'profession', label: 'Proof of profession / employment', icon: '💼' },
  { value: 'certification', label: 'Certification / credential', icon: '📜' },
  { value: 'examResult', label: 'Exam / qualification result', icon: '📝' }
];
const DOC_ICON = Object.fromEntries(DOC_TYPES.map((d) => [d.value, d.icon]));

export default function VolunteerVerify() {
  const [docType, setDocType] = useState('certification');
  const [fileRef, setFileRef] = useState('');
  const [fileName, setFileName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [docs, setDocs] = useState([]);
  const [message, setMessage] = useState('');

  const browseFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;

    setUploading(true);
    setMessage('');
    try {
      const form = new FormData();
      form.append('file', file);
      const { data } = await client.post('/volunteers/upload', form);
      setFileRef(data.url);
      setFileName(file.name);
    } catch (err) {
      setMessage(err.response?.data?.error || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const addDoc = () => {
    if (!fileRef.trim()) return;
    setDocs([...docs, { type: docType, fileRef: fileRef.trim(), fileName }]);
    setFileRef('');
    setFileName('');
  };

  const removeDoc = (index) => {
    setDocs(docs.filter((_, i) => i !== index));
  };

  const submit = async () => {
    try {
      const { data } = await client.post('/volunteers/verify', { docs });
      setMessage(data.message);
    } catch (err) {
      setMessage(err.response?.data?.error || 'Submission failed');
    }
  };

  return (
    <div className="volunteer-page">
      <h1>🌟 Volunteer to teach children & youth</h1>
      <p className="hint">
        To teach in the social-good program, please provide proof of your expertise: your
        profession, a certification, or an exam/qualification result. An admin reviews every
        submission before your listing goes live.
      </p>

      <div className="doc-form-card">
        <div className="doc-form">
          <select value={docType} onChange={(e) => setDocType(e.target.value)}>
            {DOC_TYPES.map((d) => (
              <option key={d.value} value={d.value}>
                {d.icon} {d.label}
              </option>
            ))}
          </select>
          <label className="file-btn">
            {uploading ? 'Uploading...' : fileName ? 'Change file' : '📎 Browse files'}
            <input type="file" accept="image/png,image/jpeg,application/pdf" onChange={browseFile} hidden disabled={uploading} />
          </label>
          {fileName && <span className="hint">{fileName}</span>}
          <button className="btn-primary-gradient" onClick={addDoc} disabled={!fileRef || uploading}>+ Add document</button>
        </div>
      </div>

      {docs.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">📄</div>
          <p>You haven't added any documents yet.</p>
        </div>
      ) : (
        <ul>
          {docs.map((d, i) => (
            <li key={i}>
              {DOC_ICON[d.type] || '📄'} {d.type}: {d.fileName || d.fileRef}
              <button className="btn-danger-outline" onClick={() => removeDoc(i)}>🗑️ Remove</button>
            </li>
          ))}
        </ul>
      )}

      <button className="btn-primary-gradient" onClick={submit} disabled={docs.length === 0}>
        ✅ Submit for review
      </button>
      {message && <p className="success">{message}</p>}
    </div>
  );
}
