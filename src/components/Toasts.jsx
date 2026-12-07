import { CheckCircle2, Info, TriangleAlert } from 'lucide-react';
import { useApp } from '../state.jsx';

const ICONS = {
  error: TriangleAlert,
  success: CheckCircle2,
  info: Info,
};

export default function Toasts() {
  const { toasts } = useApp();
  if (!toasts.length) return null;
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((toast) => {
        const Icon = ICONS[toast.tone] || Info;
        return (
          <div key={toast.id} className={`toast ${toast.tone}`}>
            <Icon size={16} />
            <span>{toast.message}</span>
          </div>
        );
      })}
    </div>
  );
}
