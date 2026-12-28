import { useEffect, useState } from 'react';
import { CircleHelp, Images, LayoutDashboard, MoonStar, Play, SlidersHorizontal } from 'lucide-react';
import { api } from '../../api';

export type AdminTab = 'overview' | 'library' | 'playback' | 'display';

const navigation = [
  { id: 'overview' as const, label: '概览', icon: LayoutDashboard },
  { id: 'library' as const, label: '照片库', icon: Images },
  { id: 'playback' as const, label: '播放设置', icon: SlidersHorizontal },
  { id: 'display' as const, label: '显示与夜间', icon: MoonStar },
];

function isLocalHost(host: string): boolean {
  const name = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (name === 'localhost' || name === '::1' || name.endsWith('.local')) return true;
  if (/^(127|10|192\.168)\./.test(name)) return true;
  const privateSecond = name.match(/^172\.(\d+)\./);
  return Boolean(privateSecond && Number(privateSecond[1]) >= 16 && Number(privateSecond[1]) <= 31);
}

export function Sidebar({ active, onChange, connected, onHelp }: {
  active: AdminTab; onChange: (tab: AdminTab) => void; connected: boolean; onHelp: () => void;
}) {
  const [version, setVersion] = useState('');
  useEffect(() => {
    let active = true;
    void api.health().then((health) => {
      if (active) setVersion(health.version);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const host = window.location.hostname;
  const protocol = window.location.protocol.replace(':', '').toUpperCase();
  const networkLabel = isLocalHost(host) ? '本地网络' : '远程访问';
  const statusHint = `服务运行在 NAS 上 · 当前经 ${protocol} 访问 ${window.location.host}`;

  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark"><img src="/icon-192.png" alt="" /></div>
        <div><strong>Frameo</strong><span>YOUR MEMORIES, ALIVE</span></div>
      </div>
      <nav className="main-nav" aria-label="管理导航">
        <span className="nav-caption">管理</span>
        {navigation.map((item) => (
          <button key={item.id} type="button" className={active === item.id ? 'active' : ''} onClick={() => onChange(item.id)}>
            <item.icon /><span>{item.label}</span>
          </button>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <button type="button" className="help-link" onClick={onHelp}><CircleHelp /><span>iPad 使用指南</span></button>
        <a className="open-frame-side" href="/frame" target="_blank" rel="noreferrer"><Play />进入相框</a>
        <div className="server-status" title={statusHint}><span className={connected ? 'online' : ''} /><div><strong>{connected ? '服务运行正常' : '正在连接服务'}</strong><small>NAS · {networkLabel}{version ? ` · v${version}` : ''}</small></div></div>
      </div>
    </aside>
  );
}
