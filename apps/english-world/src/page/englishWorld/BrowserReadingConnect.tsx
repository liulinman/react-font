import { useState } from 'react';
import { Button, Card, Typography } from 'antd';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import request from '@font/api';
import { useAuth } from '@/contexts/AuthContext';

const opaque = /^[A-Za-z0-9_-]{43}$/;
const extensionCallback = 'https://ibpanaiimdbfnndkcfepjfdaopgfcdnn.chromiumapp.org/english-world';

export function BrowserReadingConnect() {
  const auth = useAuth();
  const location = useLocation();
  const [query] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const redirect = query.get('redirect') ?? '';
  const challenge = query.get('challenge') ?? '';
  const state = query.get('state') ?? '';
  const scope = query.get('scope');
  const practice = scope === 'paragraph-practice';
  const valid = (scope === null || practice) && redirect === extensionCallback && opaque.test(challenge) && opaque.test(state);

  if (valid && !auth.loading && !auth.isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  async function authorize() {
    setError('');
    setBusy(true);
    try {
      const result = await request<{ redirect: string }>({
        url: '/browser-reading/authorize',
        method: 'POST',
        data: { redirect, challenge, state, ...(practice ? { scope } : {}) },
        config: { suppressErrorMessage: true },
      });
      const target = new URL(result.redirect);
      if (target.origin + target.pathname !== extensionCallback ||
          target.searchParams.get('state') !== state || !opaque.test(target.searchParams.get('code') ?? '')) {
        throw new Error('授权响应无效');
      }
      window.location.replace(target.href);
    } catch {
      setError('授权失败，请重试。');
      setBusy(false);
    }
  }

  return <main style={{ maxWidth: 520, margin: '12vh auto', padding: '0 16px' }}>
    <Card>
      <Typography.Title level={2}>连接阅读扩展</Typography.Title>
      {valid ? <>
        <Typography.Paragraph>主动查词时，扩展会发送选中的单词、原句和网页来源。点击保存后，引用才会写入你的个人词库。</Typography.Paragraph>
        {practice && <>
          <Typography.Title level={4}>段落练习与好题收藏</Typography.Title>
          <Typography.Paragraph>
            你可以为指定网站开启段落练习。扩展在本地识别正文，只有点「练这段」才会把对应段落发送到学习站点和 AI 服务出题，并使用你的 AI 额度。
          </Typography.Paragraph>
          <Typography.Paragraph>
            点「收藏」后，所选题目、原段、可用的原文链接和作答记录将保存到你的账号，供你在「好题收藏」中复习。原文链接不会随题发送给 AI。
          </Typography.Paragraph>
        </>}
        <Button type="primary" loading={busy || auth.loading} disabled={!auth.isAuthenticated} onClick={() => void authorize()}>
          {practice ? '允许查词、收词和段落练习' : '允许查词和收词'}
        </Button>
        {error && <p role="alert">{error}</p>}
      </> : <p role="alert">扩展授权地址无效，请从 Chrome 扩展重新连接。</p>}
    </Card>
  </main>;
}
