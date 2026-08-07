import { cn } from '@/lib/utils';
import { CheckCircle2, XCircle } from 'lucide-react';

interface StatusPillProps {
  ok: boolean;
  okLabel: string;
  missingLabel: string;
}

export function StatusPill({ ok, okLabel, missingLabel }: StatusPillProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
        ok
          ? 'bg-emerald-500/10 text-emerald-400 ring-1 ring-emerald-500/20'
          : 'bg-red-500/10 text-red-400 ring-1 ring-red-500/20'
      )}
    >
      {ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
      {ok ? okLabel : missingLabel}
    </span>
  );
}
