import { Expand, Home, Moon, Share, Wifi, X } from 'lucide-react';

export function HelpModal({ onClose, frameUrl }: { onClose: () => void; frameUrl: string }) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="help-modal" role="dialog" aria-modal="true" aria-labelledby="help-title" onMouseDown={(event) => event.stopPropagation()}>
        <button className="modal-close" type="button" onClick={onClose} aria-label="关闭"><X /></button>
        <span className="eyebrow">IPAD SETUP</span>
        <h2 id="help-title">让 iPad 成为常驻相框</h2>
        <p className="modal-intro">一次设置，之后从主屏幕轻点 Frameo 即可。</p>
        <ol className="setup-steps">
          <li><span><Wifi /></span><div><strong>连接同一网络</strong><p>让 iPad 与 NAS 位于同一局域网，在 Safari 打开下方地址。</p></div></li>
          <li><span><Share /></span><div><strong>添加到主屏幕</strong><p>点 Safari 的“分享”，选择“添加到主屏幕”，再点“添加”。</p></div></li>
          <li><span><Home /></span><div><strong>从主屏幕启动</strong><p>使用主屏幕上的 Frameo 图标打开，可隐藏 Safari 地址栏。</p></div></li>
          <li><span><Expand /></span><div><strong>沉浸展示</strong><p>从主屏幕图标打开即可独立展示；轻点画面唤出控制条，左右滑动可切换照片。</p></div></li>
          <li><span><Moon /></span><div><strong>减少打扰</strong><p>建议开启引导式访问，并在 iPad 设置中将自动锁定设为“永不”。</p></div></li>
        </ol>
        <div className="frame-url"><span>相框地址</span><code>{frameUrl}</code></div>
        <p className="privacy-note">所有照片仅在你的局域网内传输，不经过任何第三方云服务。</p>
      </section>
    </div>
  );
}
