import { Link } from 'react-router-dom';
import { ArrowLeft, Download, Share, Smartphone } from 'lucide-react';
import { CornerFlourishes } from '../components/DollhouseDecor';
import { Layout } from '../components/Layout';
import { assetUrl } from '../lib/config';

export function AppDownloadPage() {
  return (
    <Layout>
      <div className="max-w-2xl mx-auto space-y-5">
        <Link
          to="/me"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="w-4 h-4" />
          返回我的
        </Link>

        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[var(--ink)] tracking-tight">
          手机 App
        </h1>

        <section className="dollhouse-card p-5 sm:p-6 space-y-4">
          <CornerFlourishes />
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-2xl bg-[var(--surface-blush)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </span>
              <div>
                <div className="font-display text-xl font-bold text-[var(--ink)]">安卓 App</div>
                <div className="text-xs text-[var(--ink-muted)]">v1.0.0</div>
              </div>
            </div>
          </div>

          <a
            href={assetUrl('/downloads/LOVELO-v1.0.0.apk')}
            download="LOVELO-v1.0.0.apk"
            className="btn-primary w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full text-sm font-semibold"
          >
            <Download className="w-4 h-4" />
            下载安卓安装包 (APK)
          </a>

          <p className="text-xs text-[var(--ink-muted)]">
            下载后点击安装，若提示未知来源请允许
          </p>
        </section>

        <section className="lace-card p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-2xl bg-[var(--surface-blush)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <Share className="w-4 h-4" />
            </span>
            <h2 className="font-display text-xl font-bold text-[var(--ink)]">iPhone 桌面版</h2>
          </div>

          <ol className="space-y-2 text-sm text-[var(--ink)] pl-5 list-decimal">
            <li>用 Safari 浏览器打开本页</li>
            <li>点击底部「分享」图标</li>
            <li>选择「添加到主屏幕」</li>
          </ol>
        </section>
      </div>
    </Layout>
  );
}
