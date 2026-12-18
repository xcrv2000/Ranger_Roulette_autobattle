import { useEffect, useState } from 'react';
import { getGunRelicDef, type GunRelicId } from '@rr/shared';
import { fetchLeaderboard, type LeaderboardEntry } from '../utils/storage';
import { UI_TEXT } from '../utils/uiText';

interface LeaderboardModalProps {
  onClose: () => void;
}

export function LeaderboardModal({ onClose }: LeaderboardModalProps) {
  const [loading, setLoading] = useState(true);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [stats, setStats] = useState<{ snapshotsCount: number; championsCount: number } | null>(
    null,
  );

  useEffect(() => {
    void fetchLeaderboard().then((data) => {
      if (data) {
        setEntries(data.entries);
        setStats(data.stats);
      }
      setLoading(false);
    });
  }, []);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3">
      <div className="w-full max-w-[400px] max-h-[82dvh] bg-[#151210] border-2 border-[#f59e0b]/60 cw-reticle flex flex-col overflow-hidden shadow-2xl">
        <div className="px-4 py-3 border-b border-[#3d322a] bg-[#120f0d] flex items-center justify-between">
          <div>
            <h2 className="text-base font-black text-[#fcd34d] m-0">{UI_TEXT.title.leaderboard}</h2>
            {stats && (
              <p className="text-[11px] text-[#a69787] m-0 mt-0.5">
                全服玩家快照池：{stats.snapshotsCount} 份 · 12胜冠军：{stats.championsCount} 位
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs px-2.5 py-1 cw-chamfer-xs bg-[#27201c] text-[#f2e8da] border border-[#5b4a3e] cursor-pointer"
          >
            关闭
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {loading ? (
            <div className="text-center text-xs text-[#a69787] py-10">正在读取服务器榜单...</div>
          ) : entries.length === 0 ? (
            <div className="text-center text-xs text-[#a69787] py-10">
              暂无服务器战绩记录（离线模式或尚未有人通关）
            </div>
          ) : (
            entries.map((e, i) => {
              const relic = getGunRelicDef(e.gunRelic as GunRelicId | null);
              return (
                <div
                  key={e.id}
                  className="cw-chamfer-xs bg-[#1a1512] border border-[#3d322a] px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`text-xs font-mono font-black w-5 text-center ${
                        i === 0
                          ? 'text-[#fcd34d]'
                          : i === 1
                            ? 'text-[#f2e8da]'
                            : i === 2
                              ? 'text-[#ff6b1a]'
                              : 'text-[#6d6156]'
                      }`}
                    >
                      #{i + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#f2e8da] truncate">
                        {e.nickname}
                      </div>
                      <div className="text-[11px] text-[#a69787] flex items-center gap-1.5">
                        {relic && (
                          <span
                            className="px-1.5 cw-chamfer-xs text-[10px] font-bold"
                            style={{
                              backgroundColor: relic.colorHex,
                              color: relic.id === 'gun_two' ? '#0f172a' : '#fff',
                            }}
                          >
                            {relic.name}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-mono font-black text-[#fcd34d] tabular-nums">
                      {e.wins}胜 {e.losses}负
                    </div>
                    {e.wins >= 12 && (
                      <div className="text-[10px] text-[#10b981] font-bold">12胜夺冠</div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
