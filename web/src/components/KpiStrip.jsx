import { Activity, CheckCircle2, Clock, Users } from 'lucide-react';

export default function KpiStrip({ summary, doctors }) {
  const occupiedCount = (doctors || []).filter((d) => d.status === 'OCCUPIED').length;
  const onlineDoctorsCount = (doctors || []).filter((d) => d.status !== 'OFFLINE').length;

  const cards = [
    {
      label: 'Total Today',
      value: summary?.total ?? 0,
      subtext: `Avg wait: ${summary?.avgWaitMins ?? 0} mins`,
      icon: Users,
      accent: 'text-clinic-700 bg-clinic-50 border-clinic-100',
    },
    {
      label: 'Waiting in Queue',
      value: summary?.waiting ?? 0,
      subtext: 'Emergency prioritized first',
      icon: Clock,
      accent: 'text-amber-700 bg-amber-50 border-amber-200',
    },
    {
      label: 'Active Cabins',
      value: `${occupiedCount} / ${onlineDoctorsCount}`,
      subtext: `${summary?.inCabin ?? 0} patient(s) in consultation`,
      icon: Activity,
      accent: 'text-sky-700 bg-sky-50 border-sky-200',
    },
    {
      label: 'Completed',
      value: summary?.completed ?? 0,
      subtext: `${(summary?.noShow ?? 0) + (summary?.cancelled ?? 0)} no-show / cancelled`,
      icon: CheckCircle2,
      accent: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex items-start justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {card.label}
              </p>
              <p className="mt-1 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                {card.value}
              </p>
              <p className="mt-1 text-xs text-slate-500 truncate">{card.subtext}</p>
            </div>
            <div className={`rounded-lg border p-2.5 shrink-0 ${card.accent}`}>
              <Icon className="h-5 w-5" />
            </div>
          </div>
        );
      })}
    </div>
  );
}
