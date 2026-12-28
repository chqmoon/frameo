import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, ChevronRight, Folder, FolderCheck, HardDrive, LoaderCircle, RotateCw } from 'lucide-react';
import { api } from '../../api';
import type { DirectoryListing } from '../../types';
import { sourceName } from '../../utils';

const SYSTEM_VOLUME = /^(?:HD[A-Z]+_DATA|ZFS\d+_DATA|CACHEDEV\d+_DATA|MD\d+_DATA)$/i;

function coveringSource(sources: string[], target: string): string | undefined {
  return sources.find((source) => source !== target && (source === '' || target.startsWith(`${source}/`)));
}

export function DirectoryPicker({ sources, onChange }: { sources: string[]; onChange: (sources: string[]) => void }) {
  const [path, setPath] = useState('');
  const [listing, setListing] = useState<DirectoryListing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void api.browse(path).then((result) => { if (active) setListing(result); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : '无法读取目录'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [path, reload]);

  const currentPath = listing?.path ?? path;
  const currentSelected = listing ? sources.includes(listing.path) : false;
  const currentCover = listing ? coveringSource(sources, listing.path) : undefined;
  const directories = useMemo(() => {
    if (!listing) return [];
    if (listing.path !== '') return listing.directories;
    return listing.directories.filter((directory) => !SYSTEM_VOLUME.test(directory.name));
  }, [listing]);
  const breadcrumbs = useMemo(() => {
    const parts = currentPath.split('/').filter(Boolean);
    return [
      { name: '共享空间', path: '' },
      ...parts.map((name, index) => ({ name, path: parts.slice(0, index + 1).join('/') })),
    ];
  }, [currentPath]);

  const toggle = (target: string) => {
    if (sources.includes(target)) {
      onChange(sources.filter((source) => source !== target));
      return;
    }
    if (coveringSource(sources, target)) return;
    if (target === '') {
      onChange(['']);
      return;
    }
    onChange([
      ...sources.filter((source) => source !== '' && !source.startsWith(`${target}/`)),
      target,
    ]);
  };

  return (
    <div className="directory-picker">
      <div className="directory-toolbar">
        <button type="button" className="icon-button" aria-label="上级目录" title="上级目录" disabled={!listing || listing.parent === null} onClick={() => listing?.parent !== null && setPath(listing?.parent ?? '')}>
          <ArrowLeft />
        </button>
        <div className="directory-location"><HardDrive /><div><small>{currentPath ? '正在浏览文件夹' : 'NAS 共享空间'}</small><strong>{sourceName(currentPath)}</strong></div></div>
        <button type="button" className="icon-button" aria-label="刷新目录" title="刷新目录" onClick={() => setReload((value) => value + 1)}><RotateCw /></button>
      </div>

      <nav className="directory-breadcrumbs" aria-label="目录位置">
        {breadcrumbs.map((crumb, index) => (
          <span key={crumb.path || 'root'}>
            {index > 0 && <ChevronRight />}
            <button type="button" className={index === breadcrumbs.length - 1 ? 'current' : ''} onClick={() => setPath(crumb.path)}>{crumb.name}</button>
          </span>
        ))}
      </nav>

      {listing && (
        <button
          type="button"
          className={`select-current ${currentSelected ? 'selected' : ''} ${currentCover ? 'included' : ''}`}
          onClick={() => toggle(listing.path)}
          aria-pressed={currentSelected}
          aria-disabled={Boolean(currentCover)}
          title={currentCover ? `已包含在 ${sourceName(currentCover)} 中` : '选择当前文件夹及其全部子目录'}
        >
          <span className="folder-check">{currentSelected || currentCover ? <Check /> : <FolderCheck />}</span>
          <div>
            <strong>{currentSelected ? '已选择此文件夹' : currentCover ? '已随上级文件夹包含' : '选择此文件夹'}</strong>
            <small>{currentCover ? `无需重复选择 · 上级来源：${sourceName(currentCover)}` : '自动包含其中的所有子文件夹'}</small>
          </div>
          {listing.directPhotos > 0 && <span className="direct-count">{listing.directPhotos} 张直接照片</span>}
        </button>
      )}

      <div className="directory-list">
        {loading && <div className="directory-loading"><LoaderCircle className="spin" /><span>正在读取文件夹…</span></div>}
        {!loading && error && <div className="directory-empty"><p>{error}</p><button type="button" onClick={() => setReload((value) => value + 1)}>重试</button></div>}
        {!loading && !error && directories.length === 0 && <div className="directory-empty"><Folder /><p>这里没有可选择的子文件夹</p><small>如果当前目录有照片，可直接选择当前文件夹。</small></div>}
        {!loading && !error && directories.map((directory) => {
          const selected = sources.includes(directory.path);
          const cover = coveringSource(sources, directory.path);
          const included = selected || Boolean(cover);
          return (
            <div className={`directory-row ${included ? 'selected' : ''} ${cover ? 'included' : ''}`} key={directory.path}>
              <button
                type="button"
                className="directory-select"
                aria-label={`${selected ? '取消选择' : cover ? '已包含' : '选择'} ${directory.name}`}
                aria-pressed={selected}
                aria-disabled={Boolean(cover)}
                title={cover ? `已包含在 ${sourceName(cover)} 中` : selected ? '取消选择' : '选择此文件夹及全部子目录'}
                onClick={() => toggle(directory.path)}
              >
                {included ? <Check /> : <Folder />}
              </button>
              <button type="button" className="directory-open" onClick={() => setPath(directory.path)}>
                <span>{directory.name}</span>
                <small>{cover ? `已由 ${sourceName(cover)} 包含` : directory.path}</small>
              </button>
              <button type="button" className="directory-enter" aria-label={`打开 ${directory.name}`} title="打开文件夹" onClick={() => setPath(directory.path)}><ChevronRight /></button>
            </div>
          );
        })}
      </div>
      <div className="directory-footer"><span>{currentPath ? '子文件夹' : '共享空间'}</span><strong>{directories.length} 项</strong><small>勾选即包含全部下级目录</small></div>
    </div>
  );
}
