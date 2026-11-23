'use client';

/**
 * 根布局级兜底错误页：global-error 会替换 root layout，globals.css 不保证已加载，
 * 因此这里只用内联样式，不依赖 Tailwind class。
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="zh-CN">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#f5f5f5',
          color: '#171717',
          fontFamily:
            'ui-sans-serif, system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: 420,
            padding: 24,
            border: '1px solid #e5e5e5',
            borderRadius: 12,
            background: '#fff',
            textAlign: 'center',
          }}
        >
          <h1 style={{ fontSize: 18, margin: '0 0 8px' }}>应用加载失败</h1>
          <p style={{ fontSize: 13, color: '#737373', margin: '0 0 16px' }}>
            {error.message || '发生了未处理的异常，请重试。'}
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: 'none',
              background: '#171717',
              color: '#fafafa',
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            重试
          </button>
        </div>
      </body>
    </html>
  );
}
