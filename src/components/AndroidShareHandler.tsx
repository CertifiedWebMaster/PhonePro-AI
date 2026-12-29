import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Share2, UserPlus, X, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { parseSharedLeadParams, type SharedLeadDraft } from '../lib/androidPlayStore';
import { useAuth } from '../lib/auth';
import { createLead } from '../lib/db';

export function AndroidShareHandler() {
  const location = useLocation();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const [draft, setDraft] = useState<SharedLeadDraft | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('share_lead') !== '1') return;
    const parsed = parseSharedLeadParams(location.search);
    if (parsed) {
      setDraft(parsed);
    }
    navigate(location.pathname, { replace: true });
  }, [location.pathname, location.search, navigate]);

  if (!draft || !profile) return null;

  const handleSaveLead = async () => {
    setSaving(true);
    try {
      await createLead(profile, {
        name: draft.name,
        phone: draft.phone || 'Pending lookup',
        email: '',
        address: draft.address,
        status: 'new',
        outcome: 'interested',
        listName: 'Android Share Sheet',
        notes: draft.notes,
      });
      toast.success('Shared lead saved to CRM.');
      setDraft(null);
      navigate('/leads');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save shared lead.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 w-full max-w-sm rounded-2xl bg-[var(--bg-card)] border border-[#8BF000]/40 p-4 shadow-2xl space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 text-[#8BF000]">
          <Share2 size={16} />
          <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
            Shared from Android
          </h3>
        </div>
        <button
          type="button"
          onClick={() => setDraft(null)}
          aria-label="Dismiss shared lead"
          className="p-1 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <X size={15} />
        </button>
      </div>

      <div className="space-y-1 text-xs text-[var(--text-secondary)]">
        <div className="font-semibold text-[var(--text-primary)]">{draft.name}</div>
        {draft.phone && <div className="font-mono">{draft.phone}</div>}
        {draft.address && <div>{draft.address}</div>}
        {draft.notes && <p className="line-clamp-2 pt-1 opacity-85">{draft.notes}</p>}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSaveLead()}
          className="btn-primary flex-1 text-xs !py-2"
        >
          {saving ? <Loader2 size={13} className="animate-spin" /> : <UserPlus size={13} />}
          Save as CRM Lead
        </button>
        <button type="button" onClick={() => setDraft(null)} className="btn-secondary text-xs !py-2">
          Dismiss
        </button>
      </div>
    </div>
  );
}
