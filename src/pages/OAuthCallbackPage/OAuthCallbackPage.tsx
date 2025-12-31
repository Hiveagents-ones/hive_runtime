/**
 * OAuthCallbackPage - Handle OAuth provider callbacks
 *
 * This page receives the authorization code from OAuth providers
 * and exchanges it for JWT tokens.
 *
 * @example
 * Route: /oauth/callback/:provider?code=xxx&state=yyy
 */
import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Spin, Result, Typography } from 'antd';
import { LoadingOutlined } from '@ant-design/icons';
import {
  handleOAuthCallback,
  storeTokens,
  validateOAuthState,
  type OAuthProvider,
  OAUTH_PROVIDERS,
} from '../../api/auth';
import './OAuthCallbackPage.css';

const { Text } = Typography;

export interface OAuthCallbackPageProps {}

export function OAuthCallbackPage({}: OAuthCallbackPageProps) {
  const navigate = useNavigate();
  const { provider } = useParams<{ provider: string }>();
  const [searchParams] = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const processCallback = async () => {
      const code = searchParams.get('code');
      const state = searchParams.get('state');
      const errorParam = searchParams.get('error');

      // Check for error from provider
      if (errorParam) {
        const errorDesc = searchParams.get('error_description') || errorParam;
        setError(`授权失败: ${errorDesc}`);
        setLoading(false);
        return;
      }

      // Validate required params
      if (!code || !state) {
        setError('无效的回调参数');
        setLoading(false);
        return;
      }

      // Validate provider
      if (!provider || !Object.keys(OAUTH_PROVIDERS).includes(provider)) {
        setError('不支持的登录方式');
        setLoading(false);
        return;
      }

      // Validate state (CSRF protection)
      if (!validateOAuthState(state)) {
        setError('安全验证失败，请重新登录');
        setLoading(false);
        return;
      }

      try {
        const response = await handleOAuthCallback(
          provider as OAuthProvider,
          code,
          state
        );

        // Store tokens
        storeTokens(response.tokens.access, response.tokens.refresh);

        // Navigate to home
        if (response.is_new_user) {
          navigate('/', { state: { welcome: true, newUser: true } });
        } else {
          navigate('/', { replace: true });
        }
      } catch (err: unknown) {
        const errorMessage =
          err instanceof Error
            ? err.message
            : (err as { response?: { data?: { error?: string } } })?.response?.data
                ?.error || '登录失败，请重试';
        setError(errorMessage);
        setLoading(false);
      }
    };

    processCallback();
  }, [searchParams, provider, navigate]);

  if (loading) {
    return (
      <div className="oauth-callback-container">
        <div className="oauth-callback-loading">
          <Spin
            indicator={<LoadingOutlined style={{ fontSize: 48 }} spin />}
          />
          <Text className="oauth-callback-text">正在登录中...</Text>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="oauth-callback-container">
        <Result
          status="error"
          title="登录失败"
          subTitle={error}
          extra={
            <a href="/login" className="oauth-callback-link">
              返回登录页
            </a>
          }
        />
      </div>
    );
  }

  return null;
}

export default OAuthCallbackPage;
