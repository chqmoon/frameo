import { useEffect, useState } from 'react';
import { Eye, EyeOff, Heart, Images, LoaderCircle, Search, X } from 'lucide-react';
import { api } from '../../api';
import type { Photo, PhotoList } from '../../types';

export function PhotoGrid({ refreshKey, onChanged }: { refreshKey: string | number | null; onChanged: () => void }) {
  const [data, setData] = useState<PhotoList | null>(null);
  const [page, setPage] = useState(1);
  const [view, setView] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => { setSearch(searchInput.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void api.photos(page, view, search).then((result) => {
      if (active) setData(result);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : '照片读取失败');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, refreshKey, search, view]);

  const update = async (photo: Photo, patch: { hidden?: boolean; favorite?: boolean }) => {
    setBusyId(photo.id);
    try {
      const updated = await api.updatePhoto(photo.id, patch);
      setData((current) => current ? {
        ...current,
        items: current.items.map((item) => item.id === updated.id ? updated : item)
          .filter((item) => (view !== 'hidden' || item.hidden) && (view !== 'favorites' || item.favorite) && (view !== 'all' || !item.hidden)),
        total: Math.max(0, current.total - ((view === 'hidden' && !updated.hidden) || (view === 'favorites' && !updated.favorite) || (view === 'all' && updated.hidden) ? 1 : 0)),
      } : current);
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '更新失败');
    } finally {
      setBusyId('');
    }
  };

  return (
    <section className="photo-browser panel">
      <div className="photo-browser-toolbar">
        <div className="photo-tabs" role="tablist" aria-label="照片筛选">
          {[['all', '全部照片'], ['favorites', '收藏'], ['hidden', '已隐藏']].map(([value, label]) => (
            <button type="button" role="tab" aria-selected={view === value} className={view === value ? 'active' : ''} key={value} onClick={() => { setView(value!); setPage(1); }}>{label}</button>
          ))}
        </div>
        <label className="search-field"><Search /><input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="搜索文件名或目录" aria-label="搜索照片" />{searchInput && <button type="button" aria-label="清空搜索" onClick={() => setSearchInput('')}><X /></button>}</label>
      </div>
      {error && <div className="inline-error" role="alert">{error}</div>}
      <div className="photo-grid-wrap">
        {loading && (!data || data.items.length === 0) && <div className="grid-state"><LoaderCircle className="spin" /><p>正在取出照片…</p></div>}
        {!loading && data?.items.length === 0 && <div className="grid-state"><Images /><strong>{search ? '没有匹配的照片' : view === 'favorites' ? '还没有收藏照片' : view === 'hidden' ? '没有隐藏的照片' : '照片库还是空的'}</strong><p>{search ? '换一个关键词试试。' : '收藏或隐藏操作不会影响 NAS 上的原始文件。'}</p></div>}
        <div className={`photo-grid ${loading ? 'is-loading' : ''}`}>
          {data?.items.map((photo) => (
            <article className="photo-card" key={photo.id}>
              <div className="photo-thumb">
                <img src={photo.thumbUrl} alt={photo.filename} loading="lazy" />
                <div className="photo-actions">
                  <button type="button" className={photo.favorite ? 'favorite' : ''} disabled={busyId === photo.id} aria-label={photo.favorite ? '取消收藏' : '收藏'} onClick={() => void update(photo, { favorite: !photo.favorite })}><Heart fill={photo.favorite ? 'currentColor' : 'none'} /></button>
                  <button type="button" disabled={busyId === photo.id} aria-label={photo.hidden ? '恢复照片' : '隐藏照片'} onClick={() => void update(photo, { hidden: !photo.hidden })}>{photo.hidden ? <Eye /> : <EyeOff />}</button>
                </div>
                {photo.favorite && <span className="favorite-badge"><Heart fill="currentColor" /></span>}
              </div>
              <div className="photo-card-copy"><strong title={photo.filename}>{photo.filename}</strong><span>{photo.width && photo.height ? `${photo.width} × ${photo.height}` : '等待读取尺寸'}</span></div>
            </article>
          ))}
        </div>
      </div>
      {data && data.pages > 1 && (
        <div className="pagination">
          <button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>上一页</button>
          <span>第 {page} / {data.pages} 页 · 共 {data.total} 张</span>
          <button type="button" disabled={page >= data.pages} onClick={() => setPage((value) => value + 1)}>下一页</button>
        </div>
      )}
    </section>
  );
}
